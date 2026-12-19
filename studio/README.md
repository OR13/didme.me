# did:meme image studio

Open `public/studio.html` directly in a modern browser or visit `/studio.html` on the Next.js site over HTTPS or localhost. The bundled HTML is self-contained. No server, account or network is needed. Use this new page for symmetric hiding. The legacy homepage demo uses hardcoded credentials and an incompatible format.

1. Choose **Hide**, use the initial Night city skyline, select a style and click **Generate cover** for a new 896 × 896 image, or pick an image and check the center crop. Each click creates new artwork locally using Canvas, independent of your secret and content. The app flattens transparency on white and normalizes the image to a preset grid. Files up to 20 MB and 40 megapixels are accepted.
2. Enter a UTF-8 message or choose a binary file and label. The limit is 3,407 bytes including any file headers. Never upload private keys. The app does not inspect or certify the supplied file type.
3. Choose **Generate 256-bit key**, copy and store it securely. For human-entered secrets use a unique long random passphrase. Strings starting with `m1.` are reserved for generated keys.
4. Choose **Hide & verify**. Save the original PNG when possible. A smaller JPEG is offered only if its own verification passes. Send the key over a different trusted channel. Clear the clipboard yourself after copying.
5. On **Reveal**, load the received file and supply the same secret. Download the exact recovered bytes or read the message. The original filename is omitted. A recovered signature still requires separate signature verification. Anyone with the shared secret can produce a valid file.

## Try random examples

Select **Try random examples** to run a complete ML-KEM-768 example. The example panel keeps the main editor intact. Each **Randomize** generates new artwork, a fresh shared image key and a payload. Choose a public key, detached ML-DSA-65 signature, encrypted message or 3,407 random bytes. Edit the message and select **Run my message** to use your own text. **Repeat tests** reuses the same example.

Both the editor and the recovery lab read back the original PNG and JPEG exports at qualities 94, 80 and 40. They test a crop of eight pixels per edge, a resize to 75% saved as PNG and the same resize saved at JPEG quality 80. A lost result applies only to that copy. Screenshots and social apps are not simulated. The lab also tests a wrong image key. The resize can fail even when the original files work. The panel checks exact bytes for all payloads, decrypts the recovered encrypted messages and verifies recovered signatures against the original sample message.

Two different secrets are involved. Copy the shared image key and download a verified file to try **Reveal**. It recovers the embedded bytes. A separate temporary ML-KEM recipient secret is kept in the example panel for decryption tests. Replacing, editing or closing the example discards that secret. The example is for testing, not a way to send a decryptable message to another recipient.

## Ciphertext capacity

Choose **Ciphertext** for an already encrypted binary file up to 3,407 bytes. In the test fixture, an ML-KEM-768 encapsulation (1,088 bytes), a 12-byte nonce and a 16-byte AES-GCM tag leave 2,291 bytes for plaintext. Headers, identifiers and other framing reduce that budget. This fixture checks capacity and is not a messaging protocol. The example panel uses @noble/post-quantum and Web Crypto for local recipient simulation. The regular editor accepts pre-encrypted files. **Message** uses the built-in symmetric encryption and allows 3,407 UTF-8 bytes.

## Experimental format v1

The encoder embeds three bits per 8×8 luminance block in DCT coefficients (1,1), (2,0) and (0,2), using an even/odd quantization lattice with spacing 26. The canvas grid depends on aspect ratio. Image metadata carries no protocol fields. PNG and JPEG are decoded and authenticated again before download.

The 16-byte random salt is protected by a shortened RS(32,16) code and three copies. Generated keys use a dedicated HKDF-derived permutation of the grid for salt positions. Passphrases use public salt positions and NFC-normalized UTF-8 with PBKDF2-HMAC-SHA256 (600,000 iterations). Raw 32-byte keys use HKDF-SHA256. Each path derives 64 bytes, split equally between AES-GCM and an independent AES-CTR pseudorandom stream used for ranking locations. A fresh salt is required for every encoding. The CTR stream only shuffles locations. The encrypted, fixed-length frame contains a one-byte label, a two-byte big-endian length, data and random padding. AES-GCM authenticates the format domain and salt. Its 12-byte nonce and 16-byte tag accompany the encrypted bytes. Eighteen Reed–Solomon (255,191) codewords protect the frame. The checked-in codec is the reference for this experimental format.

## Limits

This is a research implementation. There is no guarantee of statistical undetectability, sender identity, binding to a specific cover, expiration, deletion or survival through transformations. The public passphrase bootstrap is especially detectable. Weak passphrases permit offline guessing. Reusing a key may expose repeated placement patterns. Prefer a fresh generated key for each image. Crops, resizing, screenshots, platform processing and repeated JPEG encoding may destroy the data. Keep a separate original. The app does not store secrets in local storage or send them over the network. Browser memory, extensions, clipboard history and downloaded files remain outside its control.

## Development

Run `npm ci` and `npm test` in this directory with Node 22+, Google Chrome and OpenSSL 3.5+ installed. The Playwright tests use temporary keys, the three repository covers, local file URLs, fresh page loads, actual downloads and byte comparisons. Run `npm run build` after source changes and include the updated `public/studio.html`. The embedded Reed–Solomon library is from @zxing/library under Apache-2.0. The bundled noble dependencies are MIT licensed. Third-party notices are included in the HTML.

## Landing illustration

The studio includes an original 3D sculpture with a waving paw. Use `public/lucky-cat.html` for the standalone asset or import `lucky(canvas, button)` from `studio/lucky.js`. The renderer pauses offscreen, follows the reduced-motion preference, and makes no network requests. The coin uses a hand-drawn 福 stamp so its appearance is independent of installed fonts. The landing surface reuses OR13's cracked-glass texture from `or13.io/public/cracked-glass.png` and adapts its static-noise treatment. The illustration and surface textures are independent of cover generation and encoding.
