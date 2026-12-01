'use client';
import { SendIcon } from '@/components/icons';
import { ContentShareButton } from '@/components/common/ContentShareButton';
export function ShortShareButton({ id, title }: { id: string; title: string }) {
  return <ContentShareButton kind="short" id={id} title={title} className="flex items-center justify-center text-white transition-transform active:scale-90"><span className="flex h-[30px] w-[30px] items-center justify-center [&>svg]:scale-[0.8]"><SendIcon size={30} color="#fff" /></span></ContentShareButton>;
}
