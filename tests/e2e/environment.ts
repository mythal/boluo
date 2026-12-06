export const appPort = Number(process.env.BOLUO_E2E_APP_PORT ?? 3620);
export const apiPort = Number(process.env.BOLUO_E2E_API_PORT ?? 3635);
export const appUrl = `http://127.0.0.1:${appPort}`;
export const apiUrl = `http://127.0.0.1:${apiPort}`;
