'use strict';
// Gemeinsame Helfer der Quellen-Module.

const zahl = (x) => (typeof x === 'number' && Number.isFinite(x) ? x : null);
const istObjekt = (x) => x !== null && typeof x === 'object' && !Array.isArray(x);

module.exports = { zahl, istObjekt };
