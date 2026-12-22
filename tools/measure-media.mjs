#!/usr/bin/env node
/**
 * Mediat e provës për SAM-002 (pyetjet 5, 6 dhe 9) dhe për hapin e SAM-013 (foto 12 MP pranë videos), të prodhuara me
 * ffmpeg te `build/measure-media/`.
 *
 * Pse të prodhuara dhe jo të shkarkuara: «HEVC nuk luan» vlen vetëm kur dihet që skedari ishte një HEVC
 * Main 4.0 i vlefshëm. Një video e marrë nga interneti mund të ketë 10 bit ose një audio që TV-ja nuk e
 * mban, dhe dështimi do i ngarkohej kodekut të gabuar. Këtu çdo skedar ka kodekun, profilin dhe nivelin
 * të deklaruar te `manifest.json`, i cili shërbehet nga `npm run measure:server` dhe lexohet nga app-i.
 *
 * Vetëm `h264-1080p.mp4` ka zë (AAC), sepse kështu janë videot e vërteta. Skedarët e formateve janë pa
 * zë, që një kodek audio i pambështetur të mos fajësojë videon. `h264-1080p-pa-ze.mp4` ekziston për
 * pyetjen 6: kur dy video me zë nuk luajnë bashkë, ajo tregon nëse kufiri është te audioja.
 *
 * Përdorimi: `npm run measure:media [-- --force]`
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, statSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

export const MEDIA_DIR = join('build', 'measure-media');

const H264 = ['-c:v', 'libx264', '-preset', 'veryfast', '-profile:v', 'high', '-level:v', '4.1', '-pix_fmt', 'yuv420p',
  '-b:v', '8M', '-maxrate', '8M', '-bufsize', '16M', '-g', '60'];
const HEVC = ['-c:v', 'libx265', '-preset', 'ultrafast', '-tag:v', 'hvc1', '-pix_fmt', 'yuv420p', '-x265-params', 'log-level=error'];

/**
 * Çdo skedar: emri (= rruga `/media/<emri>`), lloji, MIME-ja me kodekun që app-i ia jep `canPlayType`,
 * dhe argumentet e koduesit. Kodeku te MIME-ja përputhet me atë që ffprobe raporton për skedarin.
 */
export const MEDIA = [
  { name: 'h264-1080p.mp4', kind: 'video', size: '1920x1080', seconds: 20, audio: true,
    mime: 'video/mp4; codecs="avc1.640029, mp4a.40.2"', label: 'H.264 High 4.1, 1080p30, me AAC',
    codec: [...H264, '-movflags', '+faststart'] },
  { name: 'h264-1080p-pa-ze.mp4', kind: 'video', size: '1920x1080', seconds: 20, audio: false,
    mime: 'video/mp4; codecs="avc1.640029"', label: 'H.264 High 4.1, 1080p30, pa zë',
    codec: [...H264, '-movflags', '+faststart'] },
  { name: 'hevc-1080p.mp4', kind: 'video', size: '1920x1080', seconds: 10, audio: false,
    mime: 'video/mp4; codecs="hvc1.1.6.L120.90"', label: 'HEVC Main 4.0, 1080p30',
    codec: [...HEVC, '-b:v', '5M', '-movflags', '+faststart'] },
  { name: 'hevc-2160p.mp4', kind: 'video', size: '3840x2160', seconds: 10, audio: false,
    mime: 'video/mp4; codecs="hvc1.1.6.L150.90"', label: 'HEVC Main 5.0, 2160p30',
    codec: [...HEVC, '-b:v', '15M', '-movflags', '+faststart'] },
  { name: 'vp9-1080p.webm', kind: 'video', size: '1920x1080', seconds: 10, audio: false,
    mime: 'video/webm; codecs="vp09.00.40.08"', label: 'VP9 profili 0, 1080p30',
    codec: ['-c:v', 'libvpx-vp9', '-deadline', 'realtime', '-cpu-used', '8', '-row-mt', '1', '-b:v', '4M', '-pix_fmt', 'yuv420p'] },
  { name: 'av1-1080p.mp4', kind: 'video', size: '1920x1080', seconds: 10, audio: false,
    mime: 'video/mp4; codecs="av01.0.08M.08"', label: 'AV1 Main 4.0, 1080p30',
    codec: ['-c:v', 'libsvtav1', '-preset', '10', '-b:v', '3M', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'] },
  { name: 'img.jpg', kind: 'image', size: '1920x1080', mime: 'image/jpeg', label: 'JPEG 1920×1080',
    codec: ['-q:v', '3'] },
  { name: 'img.webp', kind: 'image', size: '1920x1080', mime: 'image/webp', label: 'WebP 1920×1080',
    codec: ['-c:v', 'libwebp', '-quality', '80'] },
  { name: 'img.avif', kind: 'image', size: '1920x1080', mime: 'image/avif', label: 'AVIF 1920×1080',
    codec: ['-c:v', 'libaom-av1', '-still-picture', '1', '-crf', '30', '-cpu-used', '8', '-pix_fmt', 'yuv420p'] },
  // SAM-013: një foto telefoni 12 MP, si ato që serveri i pranon pa kufi përmase. Kokrriza e bën ~5 MB si një foto e
  // vërtetë: pa të, JPEG-u do ishte 0,7 MB dhe dekodimi më i lehtë se në jetë. Dy të ndryshme, që motori të mos e ndajë
  // figurën e dekoduar: hapi i mban të dyja njëherësh, si `ImagePair` i player-it (LG-054).
  { name: 'foto-12mp-a.jpg', kind: 'image', size: '4000x3000', mime: 'image/jpeg', label: 'JPEG 4000×3000 (12 MP)',
    codec: ['-vf', 'noise=alls=20:allf=u', '-q:v', '2'] },
  { name: 'foto-12mp-b.jpg', kind: 'image', size: '4000x3000', mime: 'image/jpeg', label: 'JPEG 4000×3000 (12 MP), e dyta',
    codec: ['-vf', 'hue=h=120,noise=alls=20:allf=u', '-q:v', '2'] },
];

/** Argumentet e ffmpeg-ut për një skedar. Burimi është `testsrc2`: lëvizje e vazhdueshme dhe orë në kuadër. */
export function ffmpegArgs(item, outPath) {
  const args = ['-y', '-hide_banner', '-loglevel', 'error'];
  if (item.kind === 'image') {
    args.push('-f', 'lavfi', '-i', `testsrc2=size=${item.size}:rate=1`, '-frames:v', '1');
  } else {
    args.push('-f', 'lavfi', '-i', `testsrc2=size=${item.size}:rate=30:duration=${item.seconds}`);
    if (item.audio) {
      args.push('-f', 'lavfi', '-i', `sine=frequency=440:sample_rate=48000:duration=${item.seconds}`);
    }
  }
  args.push(...item.codec);
  if (item.kind === 'video') args.push(...(item.audio ? ['-c:a', 'aac', '-b:a', '128k', '-shortest'] : ['-an']));
  args.push(outPath);
  return args;
}

/** Ajo që app-i lexon nga `/media/manifest.json`: pa argumentet e koduesit. */
export function manifestEntry(item, bytes) {
  const entry = { name: item.name, kind: item.kind, mime: item.mime, label: item.label, bytes };
  if (item.kind === 'video') entry.seconds = item.seconds;
  return entry;
}

const isMain = process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;
if (isMain) {
  const force = process.argv.includes('--force');
  const ffmpeg = process.env.FFMPEG ?? 'ffmpeg';
  mkdirSync(MEDIA_DIR, { recursive: true });
  const entries = [];
  for (const item of MEDIA) {
    const out = join(MEDIA_DIR, item.name);
    if (force || !existsSync(out)) {
      console.log(`→ ${item.name}: ${item.label}`);
      // `SVT_LOG=1`: koduesi AV1 shkruan ndryshe një faqe me «info» edhe me `-loglevel error`.
      const result = spawnSync(ffmpeg, ffmpegArgs(item, out), { stdio: 'inherit', env: { ...process.env, SVT_LOG: '1' } });
      if (result.error?.code === 'ENOENT') {
        console.error(`\n«${ffmpeg}» nuk u gjet. Instaloje (p.sh. sudo apt install ffmpeg) ose vendos FFMPEG=…`);
        process.exit(127);
      }
      if (result.status !== 0) {
        console.error(`\n✗ ${item.name}: ffmpeg dështoi (${result.status}). Koduesi mungon te ky ffmpeg?`);
        process.exit(1);
      }
    }
    entries.push(manifestEntry(item, statSync(out).size));
  }
  writeFileSync(join(MEDIA_DIR, 'manifest.json'), `${JSON.stringify({ schema: 'sam002-media/1', files: entries }, null, 2)}\n`);
  const total = entries.reduce((sum, entry) => sum + entry.bytes, 0);
  console.log(`\n✓ ${entries.length} skedarë, ${(total / 1048576).toFixed(1)} MB, te ${MEDIA_DIR}/ (+ manifest.json)`);
}
