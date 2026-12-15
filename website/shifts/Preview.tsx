import { PosterTopbar } from '../components/PosterTopbar';
import { ShiftView } from './ShiftView';
import { sample, readPlan, draftKey } from './model';

export default function ShiftPreview() {
  return <><PosterTopbar current="/account"/><main className="account-page">
    <ShiftView name="Аня" plan={readPlan(draftKey(0)) ?? sample}/>
  </main></>;
}
