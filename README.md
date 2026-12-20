# did:me.me

A browser-local vault for post-quantum certificates, signatures, ciphertexts, and messages carried in images or Auraspeak text.

- [Studio](https://didme.me/) shows the image and text workflows with public examples.
- [Vault](https://didme.me/vault) creates and opens carriers, manages files, and uses native WebCrypto for supported keys.
- [did:meme method](https://didme.me/method) and [Image Stego](https://didme.me/stego) are living standards for this project, not W3C Recommendations. They are maintained in place; the carrier wire version identifies compatibility, not a release edition.

The vault keeps keys and content in the browser. The optional local reply model downloads its assets only on request. See [the studio guide](studio/README.md) for usage, fixture provenance, limits, and tests.

## Develop

The static site builds with Node 22. For the full test suite, use Node 26, Google Chrome, and OpenSSL 4.1 on PATH so the CMS and WebCrypto tests exercise native ML-KEM support.

```sh
npm ci --prefix studio --include=dev --ignore-scripts
npm test
npm run dev
```

The dev server binds to localhost. `npm run build` generates the static site in `public/`; [Vercel configuration](vercel.json) serves it at the public routes. The GitHub [main branch](https://github.com/OR13/didme.me/tree/main) tracks the current source. Generated browser bundles are built during deployment.
