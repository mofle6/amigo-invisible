import { ejecutar } from './suite.mjs';

const fallos = await ejecutar((ok, nombre, error) => {
  console.log(`${ok ? '✅' : '❌'} ${nombre}${error ? `\n   ${error.message}` : ''}`);
});
process.exit(fallos ? 1 : 0);
