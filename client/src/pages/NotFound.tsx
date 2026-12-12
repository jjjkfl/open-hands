import { Link } from 'react-router-dom';
import { Compass } from 'lucide-react';
import { Button } from '../components/ui';

export default function NotFound() {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center text-center">
      <div className="mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-brand-50 text-brand-600">
        <Compass className="h-6 w-6" />
      </div>
      <p className="font-display text-[44px] font-semibold leading-none text-slate-900">404</p>
      <h1 className="mt-2 font-display text-xl font-semibold text-slate-900">Page not found</h1>
      <p className="mt-1.5 max-w-md text-[13.5px] text-slate-500">The page you're looking for doesn't exist or may have moved.</p>
      <Link to="/" className="mt-5"><Button>Back to dashboard</Button></Link>
    </div>
  );
}
