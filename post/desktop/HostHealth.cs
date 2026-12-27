using System;
using System.Runtime.InteropServices;

// Sample machine-wide load on the host, outside the audio and render paths.
sealed class HostHealth {
    [StructLayout(LayoutKind.Sequential)]
    struct Memory {
        public uint Size,Load;
        public ulong Total,Available,PageTotal,PageFree,VirtualTotal,VirtualFree,Extended;
    }
    [DllImport("kernel32.dll")]
    static extern bool GetSystemTimes(out ulong idle,out ulong kernel,out ulong user);
    [DllImport("kernel32.dll")]
    static extern bool GlobalMemoryStatusEx(ref Memory memory);
    ulong idle,total;
    readonly object sync=new();
    long next;
    object cached;
    public object Read(){
        lock(sync){
            long now=Environment.TickCount64;
            if(cached!=null&&now<next)return cached;
            double? cpu=null;
            if(GetSystemTimes(out ulong i,out ulong k,out ulong u)){
                ulong t=k+u;
                if(total>0&&t>total&&i>=idle)
                    cpu=Math.Clamp(1-(double)(i-idle)/(t-total),0,1);
                total=t;idle=i;
            }
            var mem=new Memory{Size=(uint)Marshal.SizeOf<Memory>()};
            double? memoryPressure=GlobalMemoryStatusEx(ref mem)?mem.Load/100d:null;
            next=now+750;
            return cached=new {cpu,memoryPressure};
        }
    }
}
