// Lee el .xlsx fuera de la página (Web Worker): con archivos de 16 MB la página ya no se congela mientras se lee.
import readXlsxFile from 'read-excel-file/web-worker';

self.onmessage = async (e: MessageEvent<File>) => {
  try {
    const [sheet] = await readXlsxFile(e.data);
    self.postMessage({ filas: sheet?.data ?? [] });
  } catch (err) {
    self.postMessage({ error: err instanceof Error ? err.message : String(err) });
  }
};
