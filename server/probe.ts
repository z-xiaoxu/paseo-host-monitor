// The same read-only Python probe runs on both hosts via stdin. Only aggregated
// usage and process names/IDs leave the host. No command lines or env are sent.
export const probe = String.raw`
import ctypes, json, os, re, subprocess, sys, time

mac = sys.platform == 'darwin'
cores = os.cpu_count()
pagesize = os.sysconf('SC_PAGE_SIZE')
ticks = os.sysconf('SC_CLK_TCK')
interval = int(sys.argv[1])
marker = re.compile(rb'(?:^|[ \x00])PASEO_AGENT_ID=([0-9a-fA-F-]{36})(?:\x00| |$)')
def run(*args):
    return subprocess.check_output(args, env=dict(os.environ, LC_ALL='C')).decode(errors='replace')

def mac_stats():
    # HOST_CPU_LOAD_INFO: user, system, idle, nice, cumulative on all CPUs.
    lib = ctypes.CDLL('/usr/lib/libSystem.B.dylib')
    stat = (ctypes.c_uint * 4)()
    port = lib.mach_host_self()
    try:
        if lib.host_statistics(port, 3, stat, ctypes.byref(ctypes.c_uint(4))):
            raise RuntimeError('host_statistics failed')
    finally:
        lib.mach_port_deallocate(ctypes.c_uint.in_dll(lib, 'mach_task_self_'), port)
    mem, pressure, swap = run('/usr/sbin/sysctl', '-n', 'hw.memsize',
        'kern.memorystatus_vm_pressure_level', 'vm.swapusage').splitlines()
    total, used = [int(float(n)*1048576) for n in re.findall(r'(?:total|used) =\s*([\d.]+)M', swap)]
    pages = dict(re.findall(r'^([^:\n]+):\s+(\d+)\.', run('/usr/bin/vm_stat'), re.M))
    occupied = sum(int(pages[k]) for k in ('Anonymous pages','Pages wired down','Pages occupied by compressor'))
    rx = tx = 0
    for line in run('/usr/sbin/netstat','-ibn').splitlines():
        f = line.split()
        if re.fullmatch(r'en\d+', f[0]) and f[2].startswith('<Link'):
            rx += int(f[-5])
            tx += int(f[-2])
    return (sum(stat),stat[2],rx,tx), dict(memory=int(mem), available=int(mem)-occupied*pagesize,
        pressure=int(pressure), swapTotal=total, swap=used)

def linux_stats():
    with open('/proc/stat') as f:
        cpu = list(map(int,f.readline().split()[1:9]))
    with open('/proc/meminfo') as f:
        m = {k:int(n)*1024 for k,n in re.findall(r'^(\w+):\s+(\d+)',f.read(),re.M)}
    rx = tx = 0
    with open('/proc/net/dev') as f:
        for line in f.readlines()[2:]:
            dev, values = line.split(':')
            if dev.strip() != 'lo':
                rx += int(values.split()[0])
                tx += int(values.split()[8])
    return (sum(cpu),cpu[3]+cpu[4],rx,tx), dict(memory=m['MemTotal'], available=m['MemAvailable'],
        pressure=None, swapTotal=m['SwapTotal'], swap=m['SwapTotal']-m['SwapFree'])

def processes():
    if mac:
        for line in run('/bin/ps','-A','-o','pid=,ppid=,rss=,time=,lstart=,comm=').splitlines():
            f = line.split(None,9)
            if len(f) < 10: continue  # exited before ps read the command
            minutes, seconds = f[3].split(':')
            # macOS may put a rewritten process title (e.g. npm exec ...) in comm.
            title = f[9]
            name = os.path.basename(title) if title.startswith('/') else title.split()[0]
            if title == 'Paseo Daemon': name = title
            yield int(f[0]), int(f[1]), int(f[2])*1024, int(minutes)*60+float(seconds), ' '.join(f[4:9]), name
    else:
        for pid in os.listdir('/proc'):
            if not pid.isdigit(): continue
            try:
                with open('/proc/'+pid+'/stat', errors='replace') as f:
                    row = f.read()
            except (FileNotFoundError,ProcessLookupError,PermissionError):
                continue
            name, fields = row[row.index('(')+1:].rsplit(')',1)
            p = fields.split()
            yield int(pid), int(p[1]), int(p[21])*pagesize, (int(p[11])+int(p[12]))/ticks, p[19], name

def agent_id(pid):
    # Look only at a new process below Paseo Daemon, not arbitrary user processes.
    if mac:
        cmd = ['/bin/ps','eww','-p',str(pid),'-o','command=']
        result = subprocess.run(cmd,stdout=subprocess.PIPE)
        if result.returncode == 1: return None  # PID exited
        result.check_returncode()
        found = marker.search(result.stdout)
    else:
        try:
            with open('/proc/%d/environ'%pid,'rb') as f:
                found = marker.search(f.read())
        except (FileNotFoundError,ProcessLookupError,PermissionError):
            return None
    return found[1].decode() if found else None

previous = {}
last = None
def sample():
    global previous,last
    now = time.monotonic()
    counters, data = mac_stats() if mac else linux_stats()
    disk = os.statvfs(os.path.expanduser('~'))
    data.update(platform='macOS' if mac else 'Linux', cores=cores, cpu=None, rx=None, tx=None,
        free=disk.f_bavail*disk.f_frsize, disk=(disk.f_blocks-disk.f_bfree+disk.f_bavail)*disk.f_frsize)
    if last:
        dt = now-last[0]
        total,idle,rx,tx = [n-o for n,o in zip(counters,last[1])]
        if total > 0: data['cpu'] = round(100*(1-idle/total),1)
        if rx >= 0 and tx >= 0: data.update(rx=round(rx/dt), tx=round(tx/dt))
    current, by_parent, roots = {}, {}, []
    for pid,parent,rss,seconds,start,name in processes():
        key = (pid,start)
        old = previous.get(key)
        cpu = round(100*(seconds-old[0])/dt,1) if old and seconds >= old[0] else None
        item = dict(pid=pid,parent=parent,rss=rss,cpu=cpu,name=name,agent=None)
        current[key] = (seconds,item)
        by_parent.setdefault(parent,[]).append(key)
        if name == 'Paseo Daemon': roots.append(pid)
    agents = {}
    def visit(pid,owner):
        for key in by_parent.get(pid,[]):
            row = current[key][1]
            old = previous.get(key)
            # A provider may run directly or under a plugin worker. Inherit the
            # first marked ancestor through shells which strip the environment.
            agent = owner or (old[1]['agent'] if old else agent_id(key[0]))
            if agent:
                row['agent'] = agent
                agents.setdefault(agent,[]).append(row)
            visit(key[0],agent)
    for root in roots: visit(root,None)
    def by_rss(p): return p['rss']
    def by_cpu(p): return p['cpu'] if p['cpu'] is not None else -1
    all_rows = [item for sec,item in current.values()]
    top = sorted(all_rows,key=by_rss,reverse=True)[:10]+sorted(all_rows,key=by_cpu,reverse=True)[:10]
    data['processes'] = list({r['pid']:r for r in top}.values())
    data['agents'] = []
    for aid,rows in agents.items():
        rates = [r['cpu'] for r in rows if r['cpu'] is not None]
        data['agents'].append(dict(id=aid, count=len(rows), root=rows[0]['name'],
            rss=sum(r['rss'] for r in rows), cpu=round(sum(rates),1) if rates else None,
            top=sorted(rows,key=by_rss,reverse=True)[:3]))
    previous,last = current,(now,counters)
    return data

while True:
    started = time.monotonic()
    print(json.dumps(sample(),separators=(',',':')),flush=True)
    time.sleep(max(0,interval-(time.monotonic()-started)))
`;
