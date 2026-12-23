import React from 'react';
import { Composition } from 'remotion';
import { Fight } from './Fight.jsx';

const video = { component: Fight, durationInFrames: 150, fps: 30, width: 1080, height: 1920 };

export const Root = () => (
  <>
    <Composition id="SamuraiFight" {...video} defaultProps={{ sound: true, look: 'samurai' }} />
    <Composition id="StickmanFight" {...video} defaultProps={{ sound: true, look: 'stickman' }} />
  </>
);
