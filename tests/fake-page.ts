/** Një `<video>` aq sa e lexon `resume-video.ts`. `play()` e nis, ose refuzohet me gabimin e dhënë. */
export function fakeVideo(state: { src?: boolean; paused?: boolean; ended?: boolean; refuse?: Error } = {}) {
  const video = {
    paused: state.paused ?? true,
    ended: state.ended ?? false,
    played: 0,
    hasAttribute: (name: string): boolean => name === 'src' && (state.src ?? true),
    play: (): Promise<void> => {
      video.played += 1;
      if (state.refuse) return Promise.reject(state.refuse);
      video.paused = false;
      return Promise.resolve();
    },
  };
  return video;
}

/** `document` aq sa duhet: gjendja, dëgjuesit dhe videot e faqes. */
export function createPage(videos: Array<ReturnType<typeof fakeVideo>> = []) {
  const listeners: Array<() => void> = [];
  const page = {
    hidden: false,
    addEventListener: (_type: 'visibilitychange', listener: () => void): void => {
      listeners.push(listener);
    },
    querySelectorAll: () => videos,
  };
  return {
    page,
    setHidden(hidden: boolean): void {
      page.hidden = hidden;
      for (const notify of listeners) notify();
    },
  };
}
