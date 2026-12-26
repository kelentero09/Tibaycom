import { CheckCircle2, Eye, Send } from 'lucide-react';
import type { QuotationStatus } from '@/server/quotations';
import { Badge } from '../ui/misc';

/** What happened to a quotation after it was sent. A quotation that was never shared by link shows nothing. */
export function QuotationStatusBadge({ status }: { status: QuotationStatus }) {
  if (status === 'accepted')
    return (
      <Badge variant="success">
        <CheckCircle2 className="size-3" aria-hidden /> Accepted
      </Badge>
    );
  if (status === 'viewed')
    return (
      <Badge variant="accent">
        <Eye className="size-3" aria-hidden /> Opened by client
      </Badge>
    );
  if (status === 'sent')
    return (
      <Badge variant="outline">
        <Send className="size-3" aria-hidden /> Link not opened yet
      </Badge>
    );
  return null;
}
