import { Link } from 'react-router-dom';
import { EmptyState } from '@/components/PageHeader';
import { Button } from '@/components/ui/button';

export default function NotFound() {
  return (
    <div className="text-center">
      <EmptyState title="Essa tela não existe" hint="O endereço pode ter mudado." />
      <Button asChild><Link to="/">Voltar ao início</Link></Button>
    </div>
  );
}
