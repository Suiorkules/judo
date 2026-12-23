import React, { useLayoutEffect, useRef, useState } from 'react';
import { AbsoluteFill, Audio, staticFile, useCurrentFrame, useVideoConfig, delayRender, continueRender } from 'remotion';
import { createFightRenderer } from './renderer.js';

export const Fight = ({ sound = true, look = 'samurai' }) => {
  const frame = useCurrentFrame();
  const { width, height } = useVideoConfig();
  const canvas = useRef(null);
  const engine = useRef(null);
  const [boot] = useState(() => delayRender('building the fight', { timeoutInMilliseconds: 240000 }));
  // render at the real output resolution (--scale sets devicePixelRatio)
  const scale = typeof window === 'undefined' ? 1 : Math.min(window.devicePixelRatio || 1, 1);
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);

  useLayoutEffect(() => {
    if (!engine.current) {
      engine.current = createFightRenderer(canvas.current, w, h, look);
      engine.current.render(frame);
      continueRender(boot);
      return;
    }
    engine.current.render(frame);
  }, [frame, w, h, look, boot]);

  return (
    <AbsoluteFill style={{ backgroundColor: '#1d1440' }}>
      <canvas ref={canvas} width={w} height={h} style={{ width: '100%', height: '100%' }} />
      {sound ? <Audio src={staticFile('fight.wav')} /> : null}
    </AbsoluteFill>
  );
};
