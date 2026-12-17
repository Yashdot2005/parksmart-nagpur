import { ShieldCheck } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, PageHeader } from '../../components/common/ui';

const SECTIONS = ['collect', 'location', 'photos', 'reports', 'retention', 'rights', 'security', 'contact'];

export default function PrivacyPage() {
  const { t } = useTranslation();
  return (
    <div className="mx-auto max-w-3xl px-4 py-6">
      <PageHeader icon={ShieldCheck} title={t('privacy.title')} subtitle={t('privacy.subtitle')} />
      <Card className="mb-4 border-brand-teal/40 bg-brand-mint/50 p-4">
        <p className="font-semibold text-brand-deep">{t('privacy.locationNotice')}</p>
      </Card>
      <div className="space-y-3">
        {SECTIONS.map((s) => (
          <Card key={s} as="section" className="p-4 sm:p-5">
            <h2 className="font-bold text-brand-deep">{t(`privacy.sections.${s}.title`)}</h2>
            <p className="mt-1.5 text-sm leading-relaxed text-ink-soft">{t(`privacy.sections.${s}.body`)}</p>
          </Card>
        ))}
      </div>
    </div>
  );
}
