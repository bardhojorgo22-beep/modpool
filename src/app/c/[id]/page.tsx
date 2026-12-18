import { CampaignView } from '@/components/CampaignView';

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  return <CampaignView id={(await params).id} />;
}
