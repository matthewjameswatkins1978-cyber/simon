/**
 * baby.connect — trusted Node host adapter tests (loopback UDP, WAV file,
 * virtual MIDI, OS transport discovery). Hardware paths are reported honestly.
 */

import assert from "node:assert/strict";
import test from "node:test";
import { promises as fs } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { oscMessage } from "../src/baby/connect/live/osc.js";
import { UdpOscHost } from "../src/live-host/osc-node.js";
import { SerialDmxTransport, UdpLightingTransport } from "../src/live-host/lighting-node.js";
import { FileAudioHost, decodeWavPcm16 } from "../src/live-host/audio-node.js";
import { VirtualMidiEndpoint, VirtualMidiTransport, createOsMidiTransport } from "../src/live-host/midi-node.js";
import { encodeArtNetDmx } from "../src/baby/connect/live/lighting.js";
import dgram from "node:dgram";

test("UDP OSC host: real loopback send/receive with allowlist", async () => {
  const peerB = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: 0, policy: { allowedEndpoints: [] } });
  const bAddr = await peerB.start();
  const peerA = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: 0, policy: { allowedEndpoints: [] } });
  const aAddr = await peerA.start();
  // Re-create endpoints with each other's actual peer addresses allowlisted.
  await peerA.close();
  await peerB.close();
  const hostA = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: 0, policy: { allowedEndpoints: [`127.0.0.1:${bAddr.port}`] } });
  const actualA = await hostA.start();
  const hostB = new UdpOscHost({ bindHost: "127.0.0.1", bindPort: bAddr.port, policy: { allowedEndpoints: [`127.0.0.1:${actualA.port}`] } });
  await hostB.start();
  try {
    const sent = await hostA.send(oscMessage("/simon/test", [{ type: "i", value: 7 }, { type: "s", value: "hi" }]), `127.0.0.1:${bAddr.port}`);
    assert.equal(sent.ok, true);
    let got = hostB.endpoint.drain();
    for (let i = 0; i < 50 && got.length === 0; i++) {
      await new Promise((r) => setTimeout(r, 10));
      got = hostB.endpoint.drain();
    }
    assert.equal(got.length, 1);
    assert.ok("address" in got[0]!.packet);
    assert.equal("address" in got[0]!.packet ? got[0]!.packet.address : "", "/simon/test");
    // disallowed peer refused
    const refused = await hostA.send(oscMessage("/nope"), "127.0.0.1:1");
    assert.equal(refused.ok, false);
  } finally {
    await hostA.close();
    await hostB.close();
  }
});

test("UDP lighting transport sends Art-Net bytes to a UDP gateway receiver", async () => {
  const receiver = dgram.createSocket("udp4");
  await new Promise<void>((resolve) => receiver.bind(0, "127.0.0.1", () => resolve()));
  const port = receiver.address().port;
  const received: Buffer[] = [];
  receiver.on("message", (m) => received.push(Buffer.from(m)));
  const transport = new UdpLightingTransport({ protocol: "artnet", host: "127.0.0.1", port });
  try {
    const bytes = encodeArtNetDmx(2, [1, 2, 3, 4], { sequence: 1 });
    const r = await transport.sendFrame({ protocol: "artnet", universe: 2, bytes });
    assert.equal(r.ok, true);
    for (let i = 0; i < 50 && received.length === 0; i++) await new Promise((res) => setTimeout(res, 10));
    assert.equal(received.length, 1);
    assert.deepEqual(Array.from(received[0]!.subarray(0, 8)), Array.from(Buffer.from("Art-Net\0")));
    assert.equal(transport.stats.sent, 1);
  } finally {
    await transport.close();
    await new Promise<void>((resolve) => receiver.close(() => resolve()));
  }
});

test("file audio host decodes PCM16 WAV and pulls bounded blocks through the host contract", async () => {
  // Minimal PCM16 mono 48k WAV with 128 frames.
  const frames = 128;
  const dataBytes = frames * 2;
  const wav = Buffer.alloc(44 + dataBytes);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + dataBytes, 4);
  wav.write("WAVE", 8);
  wav.write("fmt ", 12);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(48000, 24);
  wav.writeUInt32LE(96000, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(dataBytes, 40);
  for (let i = 0; i < frames; i++) wav.writeInt16LE(i === 0 ? 16384 : 0, 44 + i * 2);
  const decoded = decodeWavPcm16(Uint8Array.from(wav));
  assert.equal(decoded.frames, 128);
  assert.equal(decoded.planes[0]![0], 0.5);

  const dir = await fs.mkdtemp(join(tmpdir(), "simon-live-audio-"));
  const path = join(dir, "fixture.wav");
  await fs.writeFile(path, wav);
  try {
    const host = new FileAudioHost({ path });
    const devices = await host.listDevices();
    assert.equal(devices.length, 1);
    const port = (await host.open(devices[0]!.id, { sampleRate: 48000, channelsIn: 1, channelsOut: 1, bufferFrames: 64 })) as Awaited<ReturnType<FileAudioHost["open"]>> & { pullBlock(hostMs: number): readonly Float32Array[]; readonly done: boolean };
    let captured = 0;
    await port.start((ins, outs) => {
      captured = ins[0]![0]!;
      outs[0]!.set(ins[0]!);
    });
    const first = port.pullBlock(0);
    assert.equal(captured, 0.5);
    assert.equal(first[0]![0], 0.5);
    port.pullBlock(1);
    assert.equal(port.done, true);
    await port.close();
  } finally {
    await fs.rm(dir, { recursive: true, force: true });
  }
});

test("virtual MIDI host pair and OS transport discovery are bounded and safe", async () => {
  const { controller, instrument } = VirtualMidiEndpoint.createPair("host-test");
  const transport = new VirtualMidiTransport([controller, instrument]);
  const list = await transport.list();
  assert.equal(list.length, 2);
  const got: number[] = [];
  const port = await transport.open(instrument.info.id);
  port.onBytes((bytes) => got.push(...bytes));
  const cport = await transport.open(controller.info.id);
  const res = await cport.send([0x90, 60, 100]);
  assert.equal(res.ok, true);
  assert.deepEqual(got, [0x90, 60, 100]);

  const osTransport = createOsMidiTransport();
  if (osTransport) {
    const eps = await osTransport.list();
    assert.ok(Array.isArray(eps));
    await (osTransport as { close?: () => Promise<void> }).close?.();
  }
});

test("serial DMX adapter fails closed when the device path is unavailable", async () => {
  const transport = new SerialDmxTransport({ path: join(tmpdir(), "simon-missing-dmx-dir", "dmx-device") });
  const bytes = new Uint8Array(513);
  const r = await transport.sendFrame({ protocol: "dmx512", universe: 0, bytes });
  assert.equal(r.ok, false);
  assert.ok(r.error);
  assert.equal(transport.stats.sent, 0);
  await transport.close();
});
