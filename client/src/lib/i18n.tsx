import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';

export type Lang = 'en' | 'gu';

// English text is the key; missing entries fall back to English.
const GU: Record<string, string> = {
  'Could not load the security code. Wait a minute and click New code.': 'સુરક્ષા કોડ લોડ થઈ શક્યો નથી. થોડી વાર રાહ જુઓ અને નવો કોડ પર ક્લિક કરો.',
  'The security code is wrong or expired. Enter the new code shown.': 'સુરક્ષા કોડ ખોટો છે અથવા સમય પૂરો થયો છે. બતાવેલ નવો કોડ દાખલ કરો.',
  'Invalid login or password': 'લોગિન અથવા પાસવર્ડ ખોટો છે',
  'Account is disabled': 'ખાતું બંધ કરેલ છે',
  'OTP is invalid or expired': 'OTP ખોટો છે અથવા સમય પૂરો થયો છે',
  'No account matches these details': 'આ વિગતો સાથે કોઈ ખાતું મળ્યું નથી',
  'No registration found for these details': 'આ વિગતો સાથે કોઈ રજીસ્ટ્રેશન મળ્યું નથી',
  'No application found for this advertisement': 'આ જાહેરાત માટે કોઈ અરજી મળી નથી',
  'An account with this email already exists': 'આ ઈમેલ સાથે ખાતું પહેલેથી છે',
  'An account with this mobile number already exists': 'આ મોબાઈલ નંબર સાથે ખાતું પહેલેથી છે',
  Advertisements: 'જાહેરાતો',
  'Application Status': 'અરજીની સ્થિતિ',
  'New Registration': 'નવું રજીસ્ટ્રેશન',
  Login: 'લૉગિન',
  Logout: 'લૉગઆઉટ',
  Dashboard: 'ડેશબોર્ડ',
  'My Profile': 'મારી પ્રોફાઇલ',
  'My Applications': 'મારી અરજીઓ',
  'Find my number': 'મારો નંબર શોધો',
  'Online Candidate Registration System': 'ઓનલાઇન ઉમેદવાર નોંધણી પ્રણાલી',
  'Signed in as': 'લૉગિન થયેલ',
  'OTR No.': 'ઓ.ટી.આર. નં.',
  'Text size': 'અક્ષરનું કદ',
  'Security code': 'સુરક્ષા કોડ',
  'New code': 'નવો કોડ',
  'Type the characters shown': 'દર્શાવેલ અક્ષરો લખો',
  'OTR number / Email / Mobile': 'ઓ.ટી.આર. નંબર / ઇમેઇલ / મોબાઇલ',
  Password: 'પાસવર્ડ',
  'Signing in…': 'લૉગિન થઈ રહ્યું છે…',
  'Forgot password?': 'પાસવર્ડ ભૂલી ગયા?',
  'New One Time Registration': 'નવું વન ટાઇમ રજીસ્ટ્રેશન',
  'Forgot OTR / confirmation / roll number?': 'ઓ.ટી.આર. / કન્ફર્મેશન / રોલ નંબર ભૂલી ગયા?',
  'Check status': 'સ્થિતિ તપાસો',
  Results: 'પરિણામ',
  'Answer keys and results': 'આન્સર કી અને પરિણામ',
  'Check your result': 'તમારું પરિણામ જુઓ',
  'Check result': 'પરિણામ જુઓ',
  'No answer key or result has been published yet.': 'હજુ સુધી કોઈ આન્સર કી કે પરિણામ પ્રસિદ્ધ થયું નથી.',
  'Exam date': 'પરીક્ષા તારીખ',
  'Downloads': 'ડાઉનલોડ',
  'Final key': 'આખરી આન્સર કી',
  'Provisional key': 'પ્રોવિઝનલ આન્સર કી',
  'Merit list': 'મેરિટ યાદી',
  'Select': 'પસંદ કરો',
  Advertisement: 'જાહેરાત',
  'No result found for this roll number and date of birth': 'આ બેઠક નંબર અને જન્મ તારીખ માટે કોઈ પરિણામ મળ્યું નથી',
  'Application / Confirmation number': 'અરજી / કન્ફર્મેશન નંબર',
  'Date of birth': 'જન્મ તારીખ',
  'Find a lost number': 'ખોવાયેલ નંબર શોધો',
  'What did you lose?': 'શું ભૂલી ગયા છો?',
  'OTR (registration) number': 'ઓ.ટી.આર. (રજીસ્ટ્રેશન) નંબર',
  'Confirmation number': 'કન્ફર્મેશન નંબર',
  'Roll number': 'રોલ નંબર',
  'Registered mobile or email': 'નોંધાયેલ મોબાઇલ અથવા ઇમેઇલ',
  'Advertisement number': 'જાહેરાત ક્રમાંક',
  'Send to my mobile / email': 'મારા મોબાઇલ / ઇમેઇલ પર મોકલો',
  'Apply Online': 'ઓનલાઇન અરજી કરો',
  'Last date': 'છેલ્લી તારીખ',
  'Post': 'જગ્યા',
  'Exam medium': 'પરીક્ષાનું માધ્યમ',
  'Preferred exam centre': 'પસંદગીનું પરીક્ષા કેન્દ્ર',
  'Confirm application': 'અરજી કન્ફર્મ કરો',
  'Save': 'સાચવો',
  'Correct application': 'અરજીમાં સુધારો કરો',
  'Withdraw candidature': 'ઉમેદવારી પાછી ખેંચો',
  'Exam consent': 'પરીક્ષા માટે સંમતિ',
  'I will appear for the exam': 'હું પરીક્ષામાં હાજર રહીશ',
  'Late fee': 'લેટ ફી',
  'Fee': 'ફી',
  'Print application': 'અરજી પ્રિન્ટ કરો',
  'Read the advertisement carefully before applying. Keep your OTR number, application number and confirmation number safe.': 'અરજી કરતાં પહેલાં જાહેરાત ધ્યાનથી વાંચો. તમારો ઓ.ટી.આર. નંબર, અરજી નંબર અને કન્ફર્મેશન નંબર સાચવી રાખો.',
};

const Ctx = createContext<{ lang: Lang; setLang: (l: Lang) => void; t: (s: string) => string }>({ lang: 'en', setLang: () => {}, t: (s) => s });

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(() => (localStorage.getItem('lang') === 'gu' ? 'gu' : 'en'));
  const setLang = useCallback((l: Lang) => {
    localStorage.setItem('lang', l);
    setLangState(l);
  }, []);
  useEffect(() => {
    document.documentElement.lang = lang;
  }, [lang]);
  const t = useCallback((s: string) => (lang === 'gu' ? GU[s] || s : s), [lang]);
  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export const useLang = () => useContext(Ctx);
// eslint-disable-next-line react-refresh/only-export-components
export const useT = () => useContext(Ctx).t;

const SIZES = [87.5, 100, 112.5, 125];
// eslint-disable-next-line react-refresh/only-export-components
/** A- / A / A+ controls; scales the root font size so all rem-based text follows. */
export function useFontSize() {
  const [i, setI] = useState(() => {
    const v = Number(localStorage.getItem('fontStep'));
    return Number.isInteger(v) && v >= 0 && v < SIZES.length ? v : 1;
  });
  useEffect(() => {
    document.documentElement.style.fontSize = `${SIZES[i]}%`;
    localStorage.setItem('fontStep', String(i));
  }, [i]);
  return { smaller: () => setI((x) => Math.max(0, x - 1)), reset: () => setI(1), larger: () => setI((x) => Math.min(SIZES.length - 1, x + 1)), step: i, max: SIZES.length - 1 };
}
