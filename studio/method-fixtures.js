import fixtures from './demos.json' with { type: 'json' };

const expected = [
  'did:meme:k-UdU_45lVa8RCGlECfNMVFvmSP2bCVpG-HMnk2X3js',
  'did:meme:-wNX9m1RxdR8G389f5ouA5X3j45drkWMkNd_e-buITs'
];
export const demos = fixtures.images.slice(0, 2).map(({ src, secret }, i) => ({
  src,
  secret,
  did: expected[i]
}));
