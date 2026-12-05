import { WardrobeFloor } from '../wardrobe/WardrobeFloor';
import type { Floor } from './types';

type FloorSceneProps = {
  floor: Floor;
  locked: boolean;
  passed: boolean;
  onComplete: (floor: Floor) => void;
  onClose: () => void;
};

export function FloorScene({ floor, locked, passed, onComplete, onClose }: FloorSceneProps) {
  if (floor === 1) {
    return <WardrobeFloor passed={passed} onComplete={() => onComplete(floor)} onClose={onClose} />;
  }

  return <div className="blank-floor">
    <button type="button" className="story-back blank-back" onClick={onClose}>← К фасаду</button>
    <label className="complete-check blank-check"><input type="checkbox" className="floor-complete" checked={passed} disabled={passed || locked} onChange={event => { if (event.target.checked) onComplete(floor); }} /><span>Задание пройдено</span></label>
  </div>;
}
