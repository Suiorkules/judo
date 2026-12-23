import React from 'react';
import { Composition } from 'remotion';
import { Fight } from './Fight.jsx';

export const Root = () => (
  <Composition id="SamuraiFight" component={Fight} durationInFrames={150} fps={30} width={1080} height={1920} defaultProps={{ sound: true }} />
);
