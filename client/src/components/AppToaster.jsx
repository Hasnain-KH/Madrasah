import { Toaster } from 'react-hot-toast';
import { useI18n } from '../context/I18nContext.jsx';

export default function AppToaster() {
  const { language } = useI18n();
  return (
    <Toaster
      position={language === 'ur' ? 'top-left' : 'top-right'}
      gutter={12}
      containerStyle={{ top: 16, [language === 'ur' ? 'left' : 'right']: 16 }}
      toastOptions={{ duration: 4200 }}
    />
  );
}
