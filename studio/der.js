import * as asn from 'asn1js';
export const seq = (...value) => new asn.Sequence({ value });
export const set = (...value) => new asn.Set({ value });
export const int = (value) => new asn.Integer({ value });
export const oid = (value) => new asn.ObjectIdentifier({ value });
export const context = (tagNumber, ...value) =>
  new asn.Constructed({ idBlock: { tagClass: 3, tagNumber }, value });
export const octets = (valueHex) => new asn.OctetString({ valueHex });
export const bits = (valueHex, unusedBits = 0) =>
  new asn.BitString({ valueHex, unusedBits });
export const der = (value) => new Uint8Array(value.toBER(false));
