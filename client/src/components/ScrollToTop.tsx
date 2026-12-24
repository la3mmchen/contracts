import { useEffect, useState } from 'react';
import { ChevronUp } from 'lucide-react';
import { t } from '@/i18n';
import { Button } from '@/components/ui/button';

export const ScrollToTop = () => {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const onScroll = () => setIsVisible(window.scrollY > 600);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  if (!isVisible) return null;

  return (
    <Button
      variant="outline"
      size="icon"
      onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
      className="fixed bottom-20 right-4 z-20 rounded-full shadow-md md:bottom-6 md:right-6"
      aria-label={t.nav.scrollToTop}
    >
      <ChevronUp />
    </Button>
  );
};
