# Simon Connect — Windows WinMM MIDI host bridge (no native module required).
#
# Line-delimited JSON over stdin/stdout. Commands:
#   {"id":N,"cmd":"list"}
#   {"id":N,"cmd":"open","id":"out:0"|"in:0"}
#   {"id":N,"cmd":"send","id":"out:0","data":"<hex bytes>"}
#   {"id":N,"cmd":"close","id":"out:0"}
# Events: {"event":"midi","port":"in:0","data":"<hex>"}
# Hardware path is implemented but unverified in this environment.

$ErrorActionPreference = "Stop"

Add-Type -TypeDefinition @"
using System;
using System.Collections.Generic;
using System.Runtime.InteropServices;

public static class SimonWinMidi {
  [StructLayout(LayoutKind.Sequential)]
  public struct MIDIINCAPS {
    public ushort wMid, wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname;
    public uint dwSupport;
  }
  [StructLayout(LayoutKind.Sequential)]
  public struct MIDIOUTCAPS {
    public ushort wMid, wPid;
    public uint vDriverVersion;
    [MarshalAs(UnmanagedType.ByValTStr, SizeConst = 32)] public string szPname;
    public ushort wTechnology, wVoices, wNotes;
    public ushort wChannelMask;
    public uint dwSupport;
  }
  public delegate void MidiInProc(IntPtr hMidiIn, uint wMsg, UIntPtr dwInstance, UIntPtr dwParam1, UIntPtr dwParam2);
  [DllImport("winmm.dll")] public static extern uint midiInGetNumDevs();
  [DllImport("winmm.dll")] public static extern uint midiOutGetNumDevs();
  [DllImport("winmm.dll")] public static extern uint midiInGetDevCaps(UIntPtr uDeviceID, out MIDIINCAPS caps, uint cbMidiInCaps);
  [DllImport("winmm.dll")] public static extern uint midiOutGetDevCaps(UIntPtr uDeviceID, out MIDIOUTCAPS caps, uint cbMidiOutCaps);
  [DllImport("winmm.dll")] public static extern uint midiInOpen(out IntPtr hMidiIn, UIntPtr uDeviceID, MidiInProc callback, UIntPtr dwInstance, uint dwFlags);
  [DllImport("winmm.dll")] public static extern uint midiInClose(IntPtr hMidiIn);
  [DllImport("winmm.dll")] public static extern uint midiInStart(IntPtr hMidiIn);
  [DllImport("winmm.dll")] public static extern uint midiInStop(IntPtr hMidiIn);
  [DllImport("winmm.dll")] public static extern uint midiOutOpen(out IntPtr hMidiOut, UIntPtr uDeviceID, IntPtr callback, UIntPtr dwInstance, uint dwFlags);
  [DllImport("winmm.dll")] public static extern uint midiOutClose(IntPtr hMidiOut);
  [DllImport("winmm.dll")] public static extern uint midiOutShortMsg(IntPtr hMidiOut, uint dwMsg);

  public static List<object[]> ListInputs() {
    var result = new List<object[]>();
    uint n = midiInGetNumDevs();
    for (uint i = 0; i < n; i++) {
      MIDIINCAPS caps;
      if (midiInGetDevCaps((UIntPtr)i, out caps, (uint)Marshal.SizeOf(typeof(MIDIINCAPS))) == 0) result.Add(new object[] { i, caps.szPname });
    }
    return result;
  }
  public static List<object[]> ListOutputs() {
    var result = new List<object[]>();
    uint n = midiOutGetNumDevs();
    for (uint i = 0; i < n; i++) {
      MIDIOUTCAPS caps;
      if (midiOutGetDevCaps((UIntPtr)i, out caps, (uint)Marshal.SizeOf(typeof(MIDIOUTCAPS))) == 0) result.Add(new object[] { i, caps.szPname });
    }
    return result;
  }

  public static IntPtr OpenIn(uint id, MidiInProc cb) {
    IntPtr h;
    uint r = midiInOpen(out h, (UIntPtr)id, cb, UIntPtr.Zero, 0x00030000);
    if (r != 0) throw new Exception("midiInOpen failed " + r);
    midiInStart(h);
    return h;
  }
  public static void StopCloseIn(IntPtr h) {
    midiInStop(h);
    midiInClose(h);
  }
  public static IntPtr OpenOut(uint id) {
    IntPtr h;
    uint r = midiOutOpen(out h, (UIntPtr)id, IntPtr.Zero, UIntPtr.Zero, 0);
    if (r != 0) throw new Exception("midiOutOpen failed " + r);
    return h;
  }
  public static void CloseOut(IntPtr h) { midiOutClose(h); }
  public static void ShortMsg(IntPtr h, uint msg) { uint r = midiOutShortMsg(h, msg); if (r != 0) throw new Exception("midiOutShortMsg failed " + r); }
}
"@

$inputs = @{}
$outputs = @{}
$script:callback = [SimonWinMidi+MidiInProc]{
  param($h, $msg, $p1, $p2)
  if ($msg -eq 0x3C3) {
    $v = [uint64]$p1
    $b0 = $v -band 0xFF
    $b1 = ($v -shr 8) -band 0xFF
    $b2 = ($v -shr 16) -band 0xFF
    $status = $b0 -band 0xF0
    $len = if ($status -eq 0xC0 -or $status -eq 0xD0) { 2 } else { 3 }
    $hex = if ($len -eq 2) { "{0:x2}{1:x2}" -f $b0,$b1 } else { "{0:x2}{1:x2}{2:x2}" -f $b0,$b1,$b2 }
    $port = $script:activeInputPort
    if ($port) { [Console]::Out.WriteLine((@{ event="midi"; port=$port; data=$hex } | ConvertTo-Json -Compress)); [Console]::Out.Flush() }
  }
}

# Replies carry reqId: the host's correlation id (distinct from the endpoint `id` payload field).
function Reply($reqId, $obj) {
  $obj.reqId = $reqId
  [Console]::Out.WriteLine(($obj | ConvertTo-Json -Compress -Depth 6))
  [Console]::Out.Flush()
}

while ($true) {
  $line = [Console]::In.ReadLine()
  if ($null -eq $line) { break }
  if ($line.Trim() -eq "") { continue }
  try {
    $req = $line | ConvertFrom-Json
    switch ($req.cmd) {
      "list" {
        $eps = @()
        foreach ($d in [SimonWinMidi]::ListInputs()) { $eps += @{ id="in:$($d[0])"; name=$d[1]; direction="in"; kind="os"; connected=$true } }
        foreach ($d in [SimonWinMidi]::ListOutputs()) { $eps += @{ id="out:$($d[0])"; name=$d[1]; direction="out"; kind="os"; connected=$true } }
        Reply $req.reqId @{ ok=$true; endpoints=$eps }
      }
      "open" {
        $target = $req.id
        if ($target -like "in:*") {
          $dev = [uint32]($target.Substring(3))
          $h = [SimonWinMidi]::OpenIn($dev, $script:callback)
          $inputs[$target] = $h
          $script:activeInputPort = $target
          Reply $req.reqId @{ ok=$true; info=@{ id=$target; name=$target; direction="in"; kind="os"; connected=$true } }
        } elseif ($target -like "out:*") {
          $dev = [uint32]($target.Substring(4))
          $h = [SimonWinMidi]::OpenOut($dev)
          $outputs[$target] = $h
          Reply $req.reqId @{ ok=$true; info=@{ id=$target; name=$target; direction="out"; kind="os"; connected=$true } }
        } else { Reply $req.reqId @{ ok=$false; error="invalid endpoint id" } }
      }
      "send" {
        $h = $outputs[$req.id]
        if ($null -eq $h) { Reply $req.reqId @{ ok=$false; error="output not open" } }
        elseif ($req.data.Length -ne 6) { Reply $req.reqId @{ ok=$false; error="WinMM short message requires exactly 3 bytes" } }
        else {
          $msg = [Convert]::ToUInt32($req.data.Substring(4,2) + $req.data.Substring(2,2) + $req.data.Substring(0,2), 16)
          [SimonWinMidi]::ShortMsg($h, $msg)
          Reply $req.reqId @{ ok=$true }
        }
      }
      "close" {
        $target = $req.id
        if ($inputs.ContainsKey($target)) { [SimonWinMidi]::StopCloseIn($inputs[$target]); $inputs.Remove($target) }
        if ($outputs.ContainsKey($target)) { [SimonWinMidi]::CloseOut($outputs[$target]); $outputs.Remove($target) }
        Reply $req.reqId @{ ok=$true }
      }
      default { Reply $req.reqId @{ ok=$false; error="unknown command" } }
    }
  } catch {
    Reply ($req.id) @{ ok=$false; error=$_.Exception.Message }
  }
}
