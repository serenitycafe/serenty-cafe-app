import { Redirect } from 'expo-router';
import { useEntryHref } from '../lib/entry';

export default function Index() {
  return <Redirect href={useEntryHref()} />;
}
