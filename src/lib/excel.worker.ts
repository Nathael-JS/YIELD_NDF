// Lee el .xlsx fuera de la página (Web Worker): con archivos de 16 MB la página ya no se congela mientras se lee.
// `todas`: todas las hojas (ML); si no, solo la primera.
import readXlsxFile from 'read-excel-file/web-worker';

self.onmessage = async (e: MessageEvent<{ file: File; todas?: boolean }>) => {
  try {
    const hojas = await readXlsxFile(e.data.file);
    self.postMessage(e.data.todas ? { hojas: hojas.map((h) => ({ nombre: h.sheet, filas: h.data })) } : { filas: hojas[0]?.data ?? [] });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
