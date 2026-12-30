import { type Metadata } from 'next';
import Link from 'next/link';
import * as classes from '@boluo/ui/classes';
import { ThemedDocument } from '../components/global/ThemedDocument';

export const metadata: Metadata = {
  title: 'Not Found - Boluo',
};

export default function NotFound() {
  return (
    <ThemedDocument lang="en">
      <div className="bg-surface-raised border-border-raised shadow-1/2 mx-auto mt-20 flex flex-col gap-4 border p-6 md:w-[20em]">
        <h2 className="text-4xl">Not Found</h2>

        <p className="">
          This page could not be found.{' '}
          <Link href="/" className={classes.link}>
            Back
          </Link>
        </p>
        <div className="font-pixel text-text-muted text-center text-sm">(/ﾟДﾟ)/</div>
      </div>
    </ThemedDocument>
  );
}
