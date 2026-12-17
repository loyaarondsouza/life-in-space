import { ArrowLeft } from "lucide-react";
import type { WorldId } from "../App";
import PastJournal from "../components/PastJournal";
import FutureWorkspace from "../components/FutureWorkspace";
import VoidWorkspace from "../components/VoidWorkspace";
import KitchenWorkspace from "../components/KitchenWorkspace";

type World = { id: WorldId; name: string; subtitle: string };

export default function WorldPage({
  world, onBack,
}: { world: World; onBack: () => void }) {
  return (
    <section className={`world-page world-${world.id}`}>
      <button className="back-button" onClick={onBack}>
        <ArrowLeft size={16} /> BACK TO UNIVERSE
      </button>
      <div className="world-content">
        <div className="world-title-row">
          <div>
            <div className="world-heading-line">
              <h1>{world.name}</h1>
              <p className="world-subtitle">{world.subtitle}</p>
            </div>
          </div>
        </div>

        {world.id === "past" ? (
          <PastJournal />
        ) : world.id === "future" ? (
          <FutureWorkspace />
        ) : world.id === "void" ? (
          <VoidWorkspace />
        ) : (
          <KitchenWorkspace />
        )}
      </div>
      <p className="world-footnote">LIFE IN SPACE <span>·</span> A SPACE THAT IS YOURS</p>
    </section>
  );
}
