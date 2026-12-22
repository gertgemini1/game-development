/** Key art for each battlefield. */
export function MapThumb({ id, className = '' }: { id: string; className?: string }) {
  const c = `h-full w-full object-cover ${className}`;
  switch (id) {
    case 'quarry': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/nqqVcPjBaGMxuVPSHs4K5S/img_az1QZynxBIl7lhBW.jpg" alt="Quarry Fortress" className={c} />;
    case 'depot': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/szECPpP6TD9STM91HPXo2a/img_g3Eg3RBL3A5ECu4c.jpg" alt="Frozen Depot" className={c} />;
    case 'ember': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/pnTujqh48LkJDNzSani1my/img_FCqPvuf8plL9MWaM.jpg" alt="Ember Wastes" className={c} />;
    case 'dusk': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/3UdreD5akMw8ZRE6p3a1bt/img_-Iy1YrketxS8Elcr.jpg" alt="Dusk Ruins" className={c} />;
    case 'citadel': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/vTyCshwW7s1eWYk42uw1o8/img_8oeSy_PoLmm_Xt2h.jpg" alt="Sandstorm Citadel" className={c} />;
    case 'docks': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/gpVS6CHdHSJ9FSYrfS3uFU/img_2N0LwL3eGdGoEY-y.jpg" alt="Stormfront Docks" className={c} />;
    case 'monastery': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/qeMzK6cf9yEYweGX55aUv4/img_aP4Pp9x34mT-xxqZ.jpg" alt="Moonlit Monastery" className={c} />;
    case 'foundry': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/fspFRUHzLoJRVX2cDyNKVK/img_FR7pURgqwMKyCojB.jpg" alt="Iron Foundry" className={c} />;
    case 'catacombs': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/innAAgNnY4KgBsdbAJfJxT/img_mqEh8xSQ_LzZw6fM.jpg" alt="The Catacombs" className={c} />;
    case 'bunker': return <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/82Vnb72KbchDamj2netvBf/img_w8kcTy0pV_M9xq77.jpg" alt="Bunker 13" className={c} />;
    default: return <div className={`bg-muted ${c}`} />;
  }
}
