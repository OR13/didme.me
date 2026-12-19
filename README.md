# did:meme

## Private image studio

Open [the offline studio](public/studio.html) in a browser to hide and recover a message or binary file with a shared key. See [instructions and limitations](studio/README.md). The older v2 demo below uses a different format and hardcoded credentials.

What's new in v2?

TLDR: DID Meme, is no longer a "DID Method".

In v2, DID Meme is simply a way to share `did:jwk` for experimental post quantum cryptography.

<img src="./example-0.png" alt="example keys" />

If you see an image on social media you think might have an identifier inside, you can try to "resolve" the identifier from the image itself.

If this process succeeds, you can decide to trust the identifier based on the context you have for it from social media.

For example: [twitter.com/OR13b/status/1584257036966973441](https://twitter.com/OR13b/status/1584257036966973441)
