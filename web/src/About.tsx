import { EXPLORER_JOBS, BUILT_BY_JOB } from "./config";

/** The "?" view. Its words are the brief's, with the live price where it says 0.5. */
export function About({ price, contractUrl, sound, setSound, head }: { price: string; contractUrl: string; sound: boolean; setSound: (on: boolean) => void; head: React.ReactNode }) {
  return (
    <section className="view about" aria-labelledby="about-title">
      {head}
      <div className="scroll prose">
        <h2 id="about-title" className="h">what is this</h2>
        <p>a site nobody owns. a contract holds it. anyone can change it with a wish.</p>
        <h2 className="h">how</h2>
        <p>{price} imd sends your wish now.<br />from 0.1 imd you join a batch. it goes out when it reaches {price}.<br />the imd swarm then rebuilds the site as the wishes ask.<br />every wish mints a change nft. every version is kept.</p>
        <h2 className="h">what can go wrong</h2>
        <p>if the swarm refuses one wish, the whole batch fails and the imd is spent.<br />if a build never comes back, anyone can skip it after a day.</p>
        <h2 className="h">stay safe</h2>
        <p>the page on the left is built from strangers' wishes.<br />never connect a wallet or type a key inside it.</p>
        <h2 className="h">who is in charge</h2>
        <p>nobody can change the contract.<br />it pays the imd swarm, where one wallet sets the price.</p>
        <ul className="links">
          <li><a href={contractUrl} target="_blank" rel="noreferrer">contract</a></li>
          <li><a href="https://imd.fun" target="_blank" rel="noreferrer">imd.fun</a></li>
          <li><a href={`${EXPLORER_JOBS}${BUILT_BY_JOB}`} target="_blank" rel="noreferrer">how this was built</a></li>
          <li>
            <button type="button" className="btn switch" role="switch" aria-checked={sound} onClick={() => setSound(!sound)}>
              sound: <span className={sound ? "on" : undefined}>on</span> / <span className={!sound ? "on" : undefined}>off</span>
            </button>
          </li>
        </ul>
      </div>
    </section>
  );
}
