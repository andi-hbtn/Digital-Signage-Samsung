/**
 * Videot pas kthimit në ekran (SAM-019).
 *
 * Home e fsheh app-in dhe ia ndal JavaScript-in. Samsung-u nuk thotë nëse një `<video>` rinis vetë pas
 * kthimit. Nëse mbetet e ndalur, ekrani rri i ngrirë deri te afati i artikullit: gjatësia e videos plus
 * 15 s. Detektori i ngecjes i bërthamës nuk e sheh, sepse një video e ndalur nuk po dekodon.
 *
 * Bërthama nuk e lë kurrë vetë një video të ndalur me burim: `clear()` e heq `src`-në në të njëjtin hap.
 * Pra kush është e ndalur, me burim dhe e pambaruar, u ndal nga platforma. Nëse platforma e ka rinisur
 * vetë, këtu nuk ndodh asgjë.
 */

/** Pjesa e një `<video>` që duhet. */
export interface PausedVideo {
  readonly paused: boolean;
  readonly ended: boolean;
  hasAttribute(name: string): boolean;
  play(): Promise<void>;
}

/** Pjesa e `document` që duhet. Injektohet te testet. */
export interface VideoPage {
  readonly hidden: boolean;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  querySelectorAll(selector: 'video'): Iterable<PausedVideo>;
}

export interface ResumeOptions {
  page?: VideoPage;
  log?: (line: string) => void;
}

export function resumeVideosOnReturn(options: ResumeOptions = {}): void {
  const page: VideoPage = options.page ?? document;
  const log = options.log ?? ((line: string): void => console.log(line));

  page.addEventListener('visibilitychange', () => {
    if (page.hidden) return;
    const stopped = Array.from(page.querySelectorAll('video')).filter(
      // Një video e mbaruar është gjithashtu `paused`; `play()` do e niste nga fillimi.
      (video) => video.paused && !video.ended && video.hasAttribute('src'),
    );
    if (stopped.length === 0) return;
    log(
      stopped.length === 1
        ? '[kthimi në ekran] 1 video ishte ndalur; po riniset'
        : `[kthimi në ekran] ${String(stopped.length)} video ishin ndalur; po rinisen`,
    );
    for (const video of stopped) {
      video.play().catch((error: unknown) => {
        log(`[kthimi në ekran] NUK rinisi: ${error instanceof Error ? `${error.name}: ${error.message}` : String(error)}`);
      });
    }
  });
}
