// Robot del sitio externo: en pausa hasta tener una laptop donde se pueda instalar Node (robot/README.md). Solo administradores lo ven en el menú.
import { Badge } from '../components/ui.tsx';
import { useT } from '../lib/i18n.ts';
import { PageHead } from './Layout.tsx';

export default function Robot() {
  const t = useT();
  return (
    <>
      <PageHead title="Robot del sitio externo" sub="Un script de Playwright que entra al sitio, repite los pasos grabados y guarda lo que baja. Corre en la laptop de planta, no en el servidor." />
      <section className="yc-card yc-pad app-sec">
        <p><Badge tone="info">En desarrollo</Badge></p>
        <p className="app-muted">{t('En pausa: la laptop necesita Node y Playwright instalados. Los pasos están en robot/README.md.')}</p>
      </section>
    </>
  );
}
