import { Link } from 'react-router-dom';
import { t } from '@/i18n';
import { LIST_PATH } from '@/lib/overview';
import { Button } from '@/components/ui/button';

const NotFound = () => (
  <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
    <div>
      <h1 className="text-lg font-semibold">{t.notFound.title}</h1>
      <p className="text-sm text-muted-foreground">{t.notFound.text}</p>
    </div>
    <Button asChild>
      <Link to={LIST_PATH}>{t.notFound.back}</Link>
    </Button>
  </div>
);

export default NotFound;
