/** Gera dist-demo/index.html, a demonstração em um único arquivo. */
import { build } from 'vite';
process.env.VITE_DEMO = '1';
await build();
