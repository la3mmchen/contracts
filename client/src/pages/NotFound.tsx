import { Link } from 'react-router-dom';
import { LIST_PATH } from '@/lib/overview';
import { Button } from '@/components/ui/button';

const NotFound = () => (
  <div className="flex min-h-[50vh] flex-col items-center justify-center gap-4 text-center">
    <div>
      <h1 className="text-lg font-semibold">Page not found</h1>
      <p className="text-sm text-muted-foreground">This address does not exist.</p>
    </div>
    <Button asChild>
      <Link to={LIST_PATH}>Back to contracts</Link>
    </Button>
  </div>
);

export default NotFound;
