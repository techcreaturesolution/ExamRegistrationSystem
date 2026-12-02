import { useEffect, useState } from 'react';
import { api, errorMessage } from '../lib/api';
import { useT } from '../lib/i18n';
import { useMeta } from '../lib/meta';

export interface CaptchaValue {
  captchaId: string;
  captcha: string;
}
export const emptyCaptcha: CaptchaValue = { captchaId: '', captcha: '' };

/** Image security code. Change `reloadKey` after each submit: every code is single use. */
export function Captcha({ value, onChange, reloadKey = 0 }: { value: CaptchaValue; onChange: (v: CaptchaValue) => void; reloadKey?: number }) {
  const meta = useMeta();
  const t = useT();
  const [image, setImage] = useState('');
  const [reload, setReload] = useState(0);
  const [failed, setFailed] = useState('');
  useEffect(() => {
    if (!meta?.captchaEnabled) return;
    let alive = true;
    api
      .get<{ id: string; image: string }>('/public/captcha')
      .then((r) => {
        if (!alive) return;
        setFailed('');
        setImage(r.data.image);
        onChange({ captchaId: r.data.id, captcha: '' });
      })
      .catch((err) => {
        if (!alive) return;
        setImage('');
        setFailed(errorMessage(err));
        onChange({ captchaId: '', captcha: '' });
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [meta?.captchaEnabled, reloadKey, reload]);
  if (!meta?.captchaEnabled) return null;
  return (
    <div>
      <span className="label">
        {t('Security code')}
        <span className="text-rose-600"> *</span>
      </span>
      <div className="flex items-center gap-2">
        {image && <img src={image} alt={t('Security code')} className="h-[50px] w-[150px] rounded border border-slate-300" />}
        <button type="button" className="link text-sm" onClick={() => setReload((n) => n + 1)}>
          {t('New code')}
        </button>
      </div>
      {failed && (
        <p className="mt-1 text-sm text-rose-600" role="alert">
          {t('Could not load the security code. Wait a minute and click New code.')} ({t(failed)})
        </p>
      )}
      <input className="input mt-2 uppercase" value={value.captcha} onChange={(e) => onChange({ ...value, captcha: e.target.value })} placeholder={t('Type the characters shown')} maxLength={6} autoComplete="off" required aria-label={t('Security code')} />
    </div>
  );
}
