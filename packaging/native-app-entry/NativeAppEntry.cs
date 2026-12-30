using System;
using System.ComponentModel;
using System.Runtime.InteropServices;
using System.Text;

// Compiled only by the isolated GitHub Windows UI preflight. This helper
// launches an explicitly restricted, medium-integrity copy of the exact
// unpacked product, never an installer/service. No privileges are acquired.
public static class NativeAppEntry {
    const uint TOKEN_ALL_REQUIRED = 0x01u | 0x02u | 0x08u | 0x80u;
    const uint DISABLE_MAX_PRIVILEGE = 0x1;
    const uint CREATE_SUSPENDED = 0x4, CREATE_UNICODE_ENVIRONMENT = 0x400;
    const int TokenGroups=2, TokenPrivileges=3, TokenElevation=20, TokenIntegrityLevel=25;
    const uint SE_GROUP_ENABLED=0x4, SE_GROUP_USE_FOR_DENY_ONLY=0x10, SE_GROUP_INTEGRITY=0x20;
    [StructLayout(LayoutKind.Sequential)] struct SID_AND_ATTRIBUTES { public IntPtr Sid; public uint Attributes; }
    [StructLayout(LayoutKind.Sequential)] struct LUID { public uint LowPart; public int HighPart; }
    [StructLayout(LayoutKind.Sequential)] struct LUID_AND_ATTRIBUTES { public LUID Luid; public uint Attributes; }
    [StructLayout(LayoutKind.Sequential, CharSet=CharSet.Unicode)] struct STARTUPINFO {
        public int cb; public string lpReserved,lpDesktop,lpTitle;
        public int dwX,dwY,dwXSize,dwYSize,dwXCountChars,dwYCountChars,dwFillAttribute,dwFlags;
        public short wShowWindow,cbReserved2; public IntPtr lpReserved2,hStdInput,hStdOutput,hStdError;
    }
    [StructLayout(LayoutKind.Sequential)] struct PROCESS_INFORMATION { public IntPtr hProcess,hThread; public int dwProcessId,dwThreadId; }
    [StructLayout(LayoutKind.Sequential,CharSet=CharSet.Unicode)] struct FIND_DATA {
        public uint Attributes;
        public System.Runtime.InteropServices.ComTypes.FILETIME Creation,Access,Write;
        public uint SizeHigh,SizeLow,Reserved0,Reserved1;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=260)] public string FileName;
        [MarshalAs(UnmanagedType.ByValTStr,SizeConst=14)] public string AlternateFileName;
    }
    [StructLayout(LayoutKind.Sequential)] public struct RECT { public int Left,Top,Right,Bottom; }
    [StructLayout(LayoutKind.Sequential)] struct POINT { public int X,Y; }
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true,ExactSpelling=true)] static extern IntPtr FindFirstFileW(string pattern,out FIND_DATA data);
    [DllImport("kernel32.dll",CharSet=CharSet.Unicode,SetLastError=true,ExactSpelling=true)] static extern bool FindNextFileW(IntPtr find,out FIND_DATA data);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool FindClose(IntPtr find);
    [DllImport("kernel32.dll")] static extern IntPtr GetCurrentProcess();
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool CloseHandle(IntPtr h);
    [DllImport("kernel32.dll")] static extern IntPtr LocalFree(IntPtr h);
    [DllImport("kernel32.dll",SetLastError=true)] static extern uint ResumeThread(IntPtr h);
    [DllImport("kernel32.dll",SetLastError=true)] static extern bool TerminateProcess(IntPtr h,uint code);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool OpenProcessToken(IntPtr process,uint access,out IntPtr token);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool CreateRestrictedToken(IntPtr source,uint flags,uint count,ref SID_AND_ATTRIBUTES disabled,uint del,IntPtr privileges,uint restrict,IntPtr sids,out IntPtr token);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern bool ConvertStringSidToSidW(string sid,out IntPtr p);
    [DllImport("advapi32.dll")] static extern bool EqualSid(IntPtr a,IntPtr b);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern bool LookupPrivilegeValueW(string system,string name,out LUID luid);
    [DllImport("advapi32.dll")] static extern uint GetLengthSid(IntPtr sid);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthorityCount(IntPtr sid);
    [DllImport("advapi32.dll")] static extern IntPtr GetSidSubAuthority(IntPtr sid,uint index);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool GetTokenInformation(IntPtr token,int kind,IntPtr info,uint len,out uint need);
    [DllImport("advapi32.dll",SetLastError=true)] static extern bool SetTokenInformation(IntPtr token,int kind,IntPtr info,uint len);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern bool CreateProcessAsUserW(IntPtr tok,string application,StringBuilder command,IntPtr pa,IntPtr ta,bool inherit,uint flags,IntPtr environment,string cwd,ref STARTUPINFO si,out PROCESS_INFORMATION pi);
    [DllImport("advapi32.dll",SetLastError=true,CharSet=CharSet.Unicode,ExactSpelling=true)] static extern bool CreateProcessWithTokenW(IntPtr tok,uint logon,string application,StringBuilder command,uint flags,IntPtr environment,string cwd,ref STARTUPINFO si,out PROCESS_INFORMATION pi);
    delegate bool EnumWindowsProc(IntPtr hwnd,IntPtr data);
    [DllImport("user32.dll")] static extern bool EnumWindows(EnumWindowsProc cb,IntPtr data);
    [DllImport("user32.dll")] public static extern bool IsWindow(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsWindowVisible(IntPtr hwnd);
    [DllImport("user32.dll")] public static extern bool IsIconic(IntPtr hwnd);
    [DllImport("user32.dll")] static extern uint GetWindowThreadProcessId(IntPtr hwnd,out int pid);
    [DllImport("user32.dll")] public static extern bool GetWindowRect(IntPtr hwnd,out RECT rect);
    [DllImport("user32.dll")] public static extern IntPtr GetForegroundWindow();
    [DllImport("user32.dll")] static extern IntPtr WindowFromPoint(POINT point);
    [DllImport("user32.dll")] static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
    [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr hwnd);
    [DllImport("user32.dll",SetLastError=true,ExactSpelling=true)] public static extern bool PostMessageW(IntPtr hwnd,uint msg,IntPtr w,IntPtr l);

    static Exception Err(string where) { return new Win32Exception(Marshal.GetLastWin32Error(),where); }
    static IntPtr ReadToken(IntPtr token,int kind) {
        uint len;
        GetTokenInformation(token,kind,IntPtr.Zero,0,out len);
        if(len==0) throw Err("Token query size");
        IntPtr b=Marshal.AllocHGlobal(checked((int)len));
        if(!GetTokenInformation(token,kind,b,len,out len)) { Marshal.FreeHGlobal(b); throw Err("Token query"); }
        return b;
    }
    static void CheckRestricted(IntPtr token,IntPtr admin) {
        IntPtr g=ReadToken(token,TokenGroups);
        try {
            int count=Marshal.ReadInt32(g), offset=IntPtr.Size==8?8:4;
            int stride=Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES));
            if(count<0||count>4096) throw new InvalidOperationException("Invalid token group count");
            for(int i=0;i<count;i++) {
                SID_AND_ATTRIBUTES s=(SID_AND_ATTRIBUTES)Marshal.PtrToStructure(IntPtr.Add(g,offset+i*stride),typeof(SID_AND_ATTRIBUTES));
                if(EqualSid(s.Sid,admin)&&((s.Attributes&SE_GROUP_USE_FOR_DENY_ONLY)==0||(s.Attributes&SE_GROUP_ENABLED)!=0))
                    throw new InvalidOperationException("Administrative token must not launch the UI test");
            }
        } finally { Marshal.FreeHGlobal(g); }
        IntPtr level=ReadToken(token,TokenIntegrityLevel);
        try {
            SID_AND_ATTRIBUTES label=(SID_AND_ATTRIBUTES)Marshal.PtrToStructure(level,typeof(SID_AND_ATTRIBUTES));
            byte count=Marshal.ReadByte(GetSidSubAuthorityCount(label.Sid));
            if(count==0) throw new InvalidOperationException("Missing integrity level");
            int rid=Marshal.ReadInt32(GetSidSubAuthority(label.Sid,(uint)(count-1)));
            if(rid!=8192) throw new InvalidOperationException("Expected exactly medium integrity for UI test");
        } finally { Marshal.FreeHGlobal(level); }
        IntPtr elevation=ReadToken(token,TokenElevation);
        try { if(Marshal.ReadInt32(elevation)!=0)throw new InvalidOperationException("Elevated token cannot be used for this UI-only gate"); }
        finally { Marshal.FreeHGlobal(elevation); }
        LUID allowed;
        if(!LookupPrivilegeValueW(null,"SeChangeNotifyPrivilege",out allowed)) throw Err("Resolve normal traversal privilege");
        IntPtr privileges=ReadToken(token,TokenPrivileges);
        try {
            int count=Marshal.ReadInt32(privileges), stride=Marshal.SizeOf(typeof(LUID_AND_ATTRIBUTES));
            if(count<0||count>4096) throw new InvalidOperationException("Invalid token privilege count");
            for(int i=0;i<count;i++) {
                LUID_AND_ATTRIBUTES item=(LUID_AND_ATTRIBUTES)Marshal.PtrToStructure(IntPtr.Add(privileges,4+i*stride),typeof(LUID_AND_ATTRIBUTES));
                if(item.Luid.LowPart!=allowed.LowPart||item.Luid.HighPart!=allowed.HighPart)
                    throw new InvalidOperationException("Unexpected retained privilege in UI test token");
            }
        } finally { Marshal.FreeHGlobal(privileges); }
    }
    static IntPtr IsolatedEnvironment(string cwd) {
        var values=new System.Collections.Generic.SortedDictionary<string,string>(StringComparer.OrdinalIgnoreCase);
        string[] allowed={"SystemRoot","WINDIR","SystemDrive","TEMP","TMP","USERPROFILE","LOCALAPPDATA","APPDATA","ProgramFiles","ProgramFiles(x86)","ProgramW6432","ProgramData","CommonProgramFiles","CommonProgramFiles(x86)","CommonProgramW6432","PUBLIC","USERNAME","USERDOMAIN","HOMEDRIVE","HOMEPATH","COMPUTERNAME","COMSPEC","NUMBER_OF_PROCESSORS","PROCESSOR_ARCHITECTURE","OS","SESSIONNAME","WEBVIEW2_USER_DATA_FOLDER","WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS"};
        foreach(string key in allowed) {
            string value=Environment.GetEnvironmentVariable(key);
            if(!String.IsNullOrEmpty(value)&&value.IndexOf('\0')<0) values[key]=value;
        }
        if(!values.ContainsKey("SystemRoot")||!values.ContainsKey("WEBVIEW2_USER_DATA_FOLDER")||!values.ContainsKey("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS")) throw new InvalidOperationException("Missing required isolated WebView environment");
        if(!System.IO.Path.GetFullPath(values["WEBVIEW2_USER_DATA_FOLDER"]).StartsWith(System.IO.Path.GetFullPath(cwd)+System.IO.Path.DirectorySeparatorChar,StringComparison.OrdinalIgnoreCase)) throw new InvalidOperationException("WebView data must stay in this temporary guest workspace");
        values["PATH"]=System.IO.Path.Combine(values["SystemRoot"],"System32")+";"+values["SystemRoot"];
        var entries=new System.Collections.Generic.List<string>();
        foreach(var kv in values) entries.Add(kv.Key+"="+kv.Value);
        // Explicit Unicode block in both creation APIs. Do not give the app
        // the runner's action/credential/environment secrets or profile defaults.
        return Marshal.StringToHGlobalUni(String.Join("\0",entries)+"\0\0");
    }
    public static System.Diagnostics.Process Launch(string exe,string args,string cwd) {
        if(args!=""&&args!="--tray") throw new ArgumentException("Unexpected application argument");
        if(!System.IO.Path.IsPathRooted(exe)||!System.IO.Path.IsPathRooted(cwd)||!System.IO.File.Exists(exe)) throw new ArgumentException("Expected exact existing app path");
        if(exe.IndexOf('"')>=0) throw new ArgumentException("Invalid application path");
        IntPtr source=IntPtr.Zero, token=IntPtr.Zero, admin=IntPtr.Zero, medium=IntPtr.Zero, label=IntPtr.Zero, actual=IntPtr.Zero, environment=IntPtr.Zero;
        PROCESS_INFORMATION pi=new PROCESS_INFORMATION(); bool started=false, resumed=false;
        System.Diagnostics.Process managed=null;
        try {
            if(!OpenProcessToken(GetCurrentProcess(),TOKEN_ALL_REQUIRED,out source)) throw Err("Open runner token");
            if(!ConvertStringSidToSidW("S-1-5-32-544",out admin)||!ConvertStringSidToSidW("S-1-16-8192",out medium)) throw Err("Create fixed SIDs");
            SID_AND_ATTRIBUTES disable=new SID_AND_ATTRIBUTES{Sid=admin,Attributes=0};
            if(!CreateRestrictedToken(source,DISABLE_MAX_PRIVILEGE,1,ref disable,0,IntPtr.Zero,0,IntPtr.Zero,out token)) throw Err("Create restricted token");
            int n=Marshal.SizeOf(typeof(SID_AND_ATTRIBUTES)), sidBytes=checked((int)GetLengthSid(medium));
            label=Marshal.AllocHGlobal(n+sidBytes);
            IntPtr embedded=IntPtr.Add(label,n);
            byte[] sid=new byte[sidBytes];Marshal.Copy(medium,sid,0,sidBytes);Marshal.Copy(sid,0,embedded,sidBytes);
            SID_AND_ATTRIBUTES mandatory=new SID_AND_ATTRIBUTES{Sid=embedded,Attributes=SE_GROUP_INTEGRITY};
            Marshal.StructureToPtr(mandatory,label,false);
            if(!SetTokenInformation(token,TokenIntegrityLevel,label,(uint)(n+sidBytes))) throw Err("Set medium integrity");
            CheckRestricted(token,admin);
            environment=IsolatedEnvironment(cwd);
            STARTUPINFO si=new STARTUPINFO();si.cb=Marshal.SizeOf(typeof(STARTUPINFO));si.lpDesktop="winsta0\\default";
            string line="\""+exe+"\""+(args==""?"":" "+args);
            // The token is derived from our own and remains restricted in both
            // APIs. If neither works, fail; never fall back to runner's token.
            started=CreateProcessAsUserW(token,exe,new StringBuilder(line),IntPtr.Zero,IntPtr.Zero,false,CREATE_SUSPENDED|CREATE_UNICODE_ENVIRONMENT,environment,cwd,ref si,out pi);
            if(!started) started=CreateProcessWithTokenW(token,0,exe,new StringBuilder(line),CREATE_SUSPENDED|CREATE_UNICODE_ENVIRONMENT,environment,cwd,ref si,out pi);
            if(!started) throw Err("Create restricted UI process");
            if(!OpenProcessToken(pi.hProcess,0x8,out actual)) throw Err("Inspect actual suspended token");
            CheckRestricted(actual,admin);
            // Retain a managed process handle and creation evidence while the
            // new process is still suspended. Even a fast second invocation
            // must have an observable real exit code, not a racy PID lookup.
            managed=System.Diagnostics.Process.GetProcessById(pi.dwProcessId);
            IntPtr retained=managed.Handle;
            DateTime creation=managed.StartTime;
            if(retained==IntPtr.Zero||creation==DateTime.MinValue) throw new InvalidOperationException("Missing managed process identity");
            if(ResumeThread(pi.hThread)!=1u) throw Err("Resume verified singly-suspended restricted UI process");
            resumed=true; return managed;
        } finally {
            if(started&&!resumed) TerminateProcess(pi.hProcess,125);
            if(!resumed&&managed!=null) managed.Dispose();
            if(pi.hThread!=IntPtr.Zero) CloseHandle(pi.hThread);
            if(pi.hProcess!=IntPtr.Zero) CloseHandle(pi.hProcess);
            if(actual!=IntPtr.Zero) CloseHandle(actual);
            if(token!=IntPtr.Zero) CloseHandle(token);
            if(source!=IntPtr.Zero) CloseHandle(source);
            if(admin!=IntPtr.Zero) LocalFree(admin);
            if(medium!=IntPtr.Zero) LocalFree(medium);
            if(label!=IntPtr.Zero) Marshal.FreeHGlobal(label);
            if(environment!=IntPtr.Zero) Marshal.FreeHGlobal(environment);
        }
    }
    public static bool NoNulloraPipe() {
        // File-system enumeration of the local named pipe namespace; no pipe
        // handle is opened and no data or requests are sent to any endpoint.
        FIND_DATA data;IntPtr find=FindFirstFileW(@"\\.\pipe\*",out data);
        if(find==new IntPtr(-1)) {
            int error=Marshal.GetLastWin32Error();
            if(error==2||error==18)return true;
            throw new Win32Exception(error,"Cannot verify absence of Nullora IPC pipe names");
        }
        try {
            int count=0;
            do {
                if(++count>100000)throw new InvalidOperationException("Pipe namespace exceeded the verification bound");
                if(String.Equals(data.FileName,"nullora",StringComparison.OrdinalIgnoreCase)||String.Equals(data.FileName,"nullora-dry",StringComparison.OrdinalIgnoreCase))return false;
                if(FindNextFileW(find,out data))continue;
                int error=Marshal.GetLastWin32Error();
                if(error==18)return true;
                throw new Win32Exception(error,"Incomplete pipe name enumeration");
            }while(true);
        } finally { FindClose(find); }
    }
    public static bool OwnVisibleRectangle(IntPtr hwnd,int expectedPid) {
        int pid;GetWindowThreadProcessId(hwnd,out pid);RECT r;
        if(pid!=expectedPid||!IsWindow(hwnd)||!IsWindowVisible(hwnd)||IsIconic(hwnd)||!GetWindowRect(hwnd,out r)||GetForegroundWindow()!=hwnd) return false;
        int w=r.Right-r.Left,h=r.Bottom-r.Top;if(w<300||h<240)return false;
        foreach(int x in new[]{1,5,9})foreach(int y in new[]{1,5,9}) {
            IntPtr under=WindowFromPoint(new POINT{X=r.Left+w*x/10,Y=r.Top+h*y/10});
            if(under==IntPtr.Zero||GetAncestor(under,2)!=hwnd)return false;
        }
        return true;
    }
    public static bool AnyVisibleWindow(int pid) {
        bool visible=false;
        EnumWindows((h,d)=>{int p;GetWindowThreadProcessId(h,out p);if(p==pid&&IsWindowVisible(h)){visible=true;return false;}return true;},IntPtr.Zero);
        return visible;
    }
    static IntPtr MainWindow(int pid,bool mustBeVisible) {
        IntPtr found=IntPtr.Zero;
        EnumWindows((h,d)=>{
            int p; GetWindowThreadProcessId(h,out p);
            RECT r;
            if(p==pid&&(!mustBeVisible||(IsWindowVisible(h)&&!IsIconic(h)))&&GetWindowRect(h,out r)&&r.Right-r.Left>=300&&r.Bottom-r.Top>=240) { found=h;return false; }
            return true;
        },IntPtr.Zero);
        return found;
    }
    public static IntPtr VisibleWindow(int pid) {return MainWindow(pid,true);}
    public static IntPtr ExistingMainWindow(int pid) {return MainWindow(pid,false);}
}
