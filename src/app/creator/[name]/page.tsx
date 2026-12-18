import { CreatorView } from '@/components/CreatorView';

export default async function Page({ params }: { params: Promise<{ name: string }> }) {
  return <CreatorView name={decodeURIComponent((await params).name)} />;
}
