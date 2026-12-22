import glastasterSymbole from './mdt-glastaster-symbole/extension.js';
import bedienzentraleSymbole from './mdt-bedienzentrale-symbole/extension.js';
import openknxLogik from '../../shared/extensions/openknx-logik/extension.js';
import schneiderDali from './schneider-dali-gateway/extension.js';

export { descriptorErrors, matchesApplication } from '../../shared/extensions/shared/descriptor.js';

export const EXTENSIONS = [glastasterSymbole, bedienzentraleSymbole, openknxLogik, schneiderDali];
