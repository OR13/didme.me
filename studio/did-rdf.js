import jsonld from 'jsonld';
import localCidContext from './cid-context.json' with { type: 'json' };
import { cidContext, documentContext } from './did-meme.js';

const documentLoader = async (url) => {
  if (url !== cidContext) throw Error('Unrecognized JSON-LD context.');
  return { contextUrl: null, documentUrl: url, document: localCidContext };
};

export const toNQuads = (document) =>
  jsonld.toRDF(document, { documentLoader, format: 'application/n-quads', safe: true });

export async function fromNQuads(quads, id) {
  const expanded = await jsonld.fromRDF(quads, { format: 'application/n-quads' });
  const framed = await jsonld.frame(expanded, {
    '@context': documentContext,
    id,
    verificationMethod: { '@embed': '@always' },
    authentication: { '@embed': '@never' },
    assertionMethod: { '@embed': '@never' },
    keyAgreement: { '@embed': '@never' }
  }, { documentLoader, omitGraph: true });
  for (const name of ['verificationMethod', 'authentication', 'assertionMethod', 'keyAgreement']) {
    if (framed[name] === null || framed[name]?.length === 0) delete framed[name];
    else if (framed[name] !== undefined && !Array.isArray(framed[name])) framed[name] = [framed[name]];
  }
  return framed;
}
