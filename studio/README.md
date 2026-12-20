# Studio guide

Start at [didme.me](https://didme.me/) or run `npm run dev` from the repository root. The app is static. The vault stores secrets and files in IndexedDB for this browser profile and origin. Clearing site data can permanently remove keys and files. The vault is not a backup or a separate browser security boundary.

## Files and certificates

Use **Import files** to add images, text, binary files, certificates, or supported CMS files. Secrets holds passphrases and ML-DSA-65 and ML-KEM-768 key pairs where native WebCrypto supports them. Generated private keys are non-extractable.

- **Make certificate** embeds a certificate-only CMS bundle in a passphrase-protected image and checks recovery before saving. It can use an existing local issuer or create one. An issuer and its leaf certificate have separate lifetimes; deleting the carrier does not retire the issuer.
- **Sign** saves a detached ML-DSA-65 signature in a new image. The vault saves an encrypted copy of the original input to support verification. **Verify** checks the detached signature against the original bytes. It does not establish certificate trust.
- **Encrypt and download** saves a single-recipient ML-KEM-768 CMS envelope locally without retaining the plaintext. **Decrypt** requires the recipient’s matching private key.
- Entries in **Certificates**, **Signatures**, and **Ciphertexts** link to their corresponding files. Imported formats are identified without implying verification or trust.

## Image Stego

Choose **Hide** to select a file and a cover, then generate or enter a passphrase. Send the verified PNG or JPEG as a file and share the passphrase separately. **Reveal** opens an original carrier with its passphrase. Editing or recompressing the image can destroy recovery. See the [Image Stego living standard](https://didme.me/stego) for the wire format and download vectors.

The [did:meme living standard](https://didme.me/method) covers the certificate-only profile. The local resolver derives the DID from the unpadded base64url SHA-256 of exact certificate DER. Supply the expected DID independently to verify the match. The resolver uses the pinned Controlled Identifiers context and exports JSON-LD and N-Quads. The CID-only representation does not meet DID 1.1’s context rule.

## Text Stego

**Hide** encodes up to 1,024 bytes into an Auraspeak carrier. **Reveal** opens a carrier with its passphrase. **Copy share link** wraps the encrypted carrier in a compressed base64url fragment; the link does not contain the passphrase. Bound replies require the original request carrier or share link. Request and reply replay checks are local to a tab. This is not cross-device replay protection.

**Local replies** may download about 167 MB from or13.io on request. Drafts are generated on the device. Removing the cached model does not remove saved secrets or files.

## Build and tests

From this directory run `npm ci --include=dev --ignore-scripts` and `npm test`. Use Node 26, Chrome, and OpenSSL 4.1 for the full test suite; the static build itself runs on Node 22. The tests cover image recovery, raw and CMS interoperability, Auraspeak transport, DID resolution, the JSON-LD/RDF round trip, and browser workflows. `npm run test:model` separately exercises the optional model download.

- `npm run build` regenerates the static HTML, method JavaScript, and public vector downloads in `../public`.
- `npm run social-card` regenerates the static social card with the studio wordmark and lucky cat. Shared links show that generic card, never message content.
- `npm run demos` regenerates the public examples using Chrome and OpenSSL. If a demo certificate changes, update the expected DID in `method-fixtures.js` and the public passphrase in `stego.html` if it changed. Do not add demo private keys to the repository.

Auraspeak code and public fixtures are based on [OR13/or13.io](https://github.com/OR13/or13.io/tree/c46d05a04cc331c064ed9d4c50912ba80f636e1a/src/auraspeak). The upstream reference identifies provenance; it is not an edition of either living standard.
