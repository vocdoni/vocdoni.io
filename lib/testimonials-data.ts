import type { TFunction } from 'i18next'

import logoAguicatRound from '@/assets/logos/logo_aguicat_round.webp'
import logoArxiversColour from '@/assets/logos/logo_arxivers_colour.webp'
import logoAtiColour from '@/assets/logos/logo_ati_colour.webp'
import logoAtiRound from '@/assets/logos/logo_ati_round.webp'
import logoBellpuigColour from '@/assets/logos/logo_bellpuig_colour.webp'
import logoBisbalRound from '@/assets/logos/logo_bisbal_round.webp'
import logoBloockColour from '@/assets/logos/logo_bloock_colour.webp'
import logoCecColour from '@/assets/logos/logo_cec_colour.webp'
import logoCoibRound from '@/assets/logos/logo_coib_round.webp'
import logoEicColour from '@/assets/logos/logo_eic_colour.webp'
import logoIcoesColour from '@/assets/logos/logo_icoes_colour.webp'
import logoOmniumColour from '@/assets/logos/logo_omnium_colour.webp'
import logoPlataformaColour from '@/assets/logos/logo_plataforma_colour.webp'

import logoArxiversRound from '@/assets/logos/logo_.arxivers_round.webp'
import logoBellpuigRound from '@/assets/logos/logo_bellpuig_round.webp'
import logoBloockRound from '@/assets/logos/logo_bloock_round.webp'
import logoCecRound from '@/assets/logos/logo_cec_round.webp'
import logoEicRound from '@/assets/logos/logo_eic_round.webp'
import logoIcoesRound from '@/assets/logos/logo_icoes_round.webp'
import logoOmniumRound from '@/assets/logos/logo_omnium_round.webp'
import logoPlataformaRound from '@/assets/logos/logo_plataforma_round.webp'
import logoErc from '@/assets/logos/erc.webp'
import logoErcRound from '@/assets/logos/logo_erc_round.webp'
import logoGranollersRound from '@/assets/logos/logo_primaries_granollers_round.webp'
import logoIntersindicalRound from '@/assets/logos/logo_intersindical_round.webp'
import logoUstecRound from '@/assets/logos/logo_ustec_round.webp'
import logoFoodcoopRound from '@/assets/logos/logo_foodcoop_round.webp'
import logoAfaCollserolaRound from '@/assets/logos/logo_afa_collserola_round.webp'
import logoHenzaRound from '@/assets/logos/logo_henza_round.webp'
import logoGobRound from '@/assets/logos/logo_gob_round.webp'

export type Testimonial = {
  name: string
  handle: string
  rating: number
  title: string
  content: string
  platformName: string
  platformImage: string
  logo: string
}

export function getTestimonialsData(t: TFunction): Testimonial[] {
  return [
    {
      name: 'Jordi Estiarte',
      handle: t('testimonials_marquee.items.0.handle', 'Mayor · Bellpuig City Council'),
      rating: 5,
      title: t('testimonials_marquee.items.0.title', 'The future of real elections'),
      content: t(
        'testimonials_marquee.items.0.content',
        "We chose Vocdoni's technology because we believe it is the future of what real elections of any kind should be. Electronic voting is open to everyone and facilitates the process for the citizenry."
      ),
      platformName: 'Bellpuig',
      platformImage: logoBellpuigColour,
      logo: logoBellpuigRound,
    },
    {
      name: 'Ton Barnils',
      handle: t('testimonials_marquee.items.1.handle', 'General Director · Centre Excursionista de Catalunya'),
      rating: 5,
      title: t('testimonials_marquee.items.1.title', 'Safe and transparent participation'),
      content: t(
        'testimonials_marquee.items.1.content',
        'We chose Vocdoni because it guarantees safe, reliable, and transparent participation for all our members at the annual general assembly.'
      ),
      platformName: 'Centre Excursionista de Catalunya',
      platformImage: logoCecColour,
      logo: logoCecRound,
    },
    {
      name: 'Anna Giralt',
      handle: t('testimonials_marquee.items.2.handle', 'Executive Manager · Òmnium Cultural'),
      rating: 5,
      title: t('testimonials_marquee.items.2.title', 'All guarantees for 180,000 members'),
      content: t(
        'testimonials_marquee.items.2.content',
        'The commitment to Vocdoni has been clear. At Òmnium Cultural we bet on a secure and verifiable voting system that would allow us to hold our statutory assemblies with all guarantees.'
      ),
      platformName: 'Òmnium',
      platformImage: logoOmniumColour,
      logo: logoOmniumRound,
    },
    {
      name: 'Oscar Tirivò',
      handle: t('testimonials_marquee.items.3.handle', 'IT Director · College of Industrial Engineers of Catalonia'),
      rating: 5,
      title: t('testimonials_marquee.items.3.title', 'Easy, secure, and scalable voting'),
      content: t(
        'testimonials_marquee.items.3.content',
        'Vocdoni provides us with an easy, secure, anonymous, and scalable voting system, completely integrated into our institutional environment. We will continue to trust it, without a doubt!'
      ),
      platformName: t('testimonials_marquee.items.3.platform_name', 'College of Industrial Engineers of Catalonia'),
      platformImage: logoEicColour,
      logo: logoEicRound,
    },
    {
      name: 'Rut Carandell',
      handle: t('testimonials_marquee.items.4.handle', 'Director · Plataforma per la Llengua'),
      rating: 5,
      title: t('testimonials_marquee.items.4.title', 'Voting across Catalan-speaking territories'),
      content: t(
        'testimonials_marquee.items.4.content',
        'Vocdoni lets us hold votes with members across all Catalan-speaking territories on equal terms. Instant counting simplifies our assemblies and ensures full transparency. We especially value that it is fully available in Catalan.'
      ),
      platformName: 'Plataforma per la Llengua',
      platformImage: logoPlataformaColour,
      logo: logoPlataformaRound,
    },
    {
      name: 'Montserrat Clavell',
      handle: t('testimonials_marquee.items.5.handle', "Secretary · Associació d'Arxivers de Catalunya"),
      rating: 5,
      title: t('testimonials_marquee.items.5.title', 'Secure voting that boosted participation'),
      content: t(
        'testimonials_marquee.items.5.content',
        'Offering members a secure and reliable voting system is essential, especially during a pandemic. Vocdoni gave us an easy-to-use tool that simplified the voting process and boosted participation.'
      ),
      platformName: 'Arxivers de Catalunya',
      platformImage: logoArxiversColour,
      logo: logoArxiversRound,
    },
    {
      name: 'Susanna Mendoza',
      handle: t('testimonials_marquee.items.6.handle', 'IT Responsible · Associació de Guies Habilitats de Catalunya'),
      rating: 5,
      title: t('testimonials_marquee.items.6.title', 'Easy to set up, great participation despite a non-tech audience'),
      content: t(
        'testimonials_marquee.items.6.content',
        'Setting up the entire voting process and centralizing all the tools for the assembly was easy, intuitive, and clear. Members complimented how well organized it was and how simple it was to use. Even in a sector that is not very tech-savvy, we got strong participation - people especially valued being able to vote in advance without attending in person. When we had a small issue with the census, technical support was fast and professional.'
      ),
      platformName: 'AGUICAT',
      platformImage: logoAguicatRound,
      logo: logoAguicatRound,
    },
    {
      name: 'Adrià Cortadellas',
      handle: t(
        'testimonials_marquee.items.7.handle',
        "Civic Participation Officer · La Bisbal d'Empordà City Council"
      ),
      rating: 5,
      title: t('testimonials_marquee.items.7.title', 'Transparent, secure, and flexible digital voting for citizens'),
      content: t(
        'testimonials_marquee.items.7.content',
        "Vocdoni powered our Bisbalenc/a de l'Any vote, boosting citizen participation and delivering transparency, security, and instant results on blockchain. We valued its security, scalability, universal verifiability, and flexibility. In 2023 it also enabled hybrid voting, greatly simplifying the entire process."
      ),
      platformName: "La Bisbal d'Empordà",
      platformImage: logoBisbalRound,
      logo: logoBisbalRound,
    },
    {
      name: 'Lluís Llibre',
      handle: t('testimonials_marquee.items.8.handle', 'Founder and CEO · BLOOCK'),
      rating: 5,
      title: t('testimonials_marquee.items.8.title', 'Enabling meaningful citizen participation'),
      content: t(
        'testimonials_marquee.items.8.content',
        "The transition to e-voting is becoming inevitable, as society is more digitally ready than ever before. Through the partnership between BLOOCK and Vocdoni, we're enabling more meaningful and ongoing citizen participation in government and institutions."
      ),
      platformName: 'BLOOCK',
      platformImage: logoBloockColour,
      logo: logoBloockRound,
    },
    {
      name: 'Víctor Bohórquez',
      handle: t('testimonials_marquee.items.9.handle', 'President · Official College of Nursing of Seville'),
      rating: 5,
      title: t('testimonials_marquee.items.9.title', 'More efficient and accessible voting'),
      content: t(
        'testimonials_marquee.items.9.content',
        'Digitizing our voting with Vocdoni has made the entire electoral process more efficient. We have made participation much easier, especially for members who could not travel, while maintaining an agile and reliable system.'
      ),
      platformName: 'ICOES',
      platformImage: logoIcoesColour,
      logo: logoIcoesRound,
    },
    {
      name: 'Lluis Serrat i Andreu',
      handle: t('testimonials_marquee.items.10.handle', 'Head of projects · Official College of Nurses of Barcelona'),
      rating: 5,
      title: t('testimonials_marquee.items.10.title', 'Fast, simple, and reliable participation'),
      content: t(
        'testimonials_marquee.items.10.content',
        'At the Official College of Nurses of Barcelona, we trust Vocdoni for all our participatory processes, ensuring members can exercise their rights from anywhere. We especially value the immediate vote count, the simplicity of the system, and the fast, effective response and guidance from its technical support, which makes the entire process agile, transparent, and reliable.'
      ),
      platformName: 'COIB',
      platformImage: logoCoibRound,
      logo: logoCoibRound,
    },
    {
      name: 'Carlo Pestelli',
      handle: t('testimonials_marquee.items.11.handle', 'President · ATI Friuli Venezia Giulia'),
      rating: 5,
      title: t('testimonials_marquee.items.11.title', 'Digital governance that makes participation easier'),
      content: t(
        'testimonials_marquee.items.11.content',
        'As Associazione Termotecnica Italiana, Friuli Venezia Giulia section, we chose to digitize our governance to make it easier for professionals to participate. Vocdoni stood out as the ideal solution for its simplicity, costs, and guarantees.'
      ),
      platformName: t('testimonials_marquee.items.11.platform_name', 'Associazione Termotecnica Italiana'),
      platformImage: logoAtiColour,
      logo: logoAtiRound,
    },
    {
      name: 'Kènia Domènech i Àlvarez',
      handle: t(
        'testimonials_marquee.items.12.handle',
        'National Secretary of Membership, Anti-repressive Struggle and Emotional Well-being · Esquerra Republicana'
      ),
      rating: 5,
      title: t('testimonials_marquee.items.12.title', 'Internal democracy with full guarantees'),
      content: t(
        'testimonials_marquee.items.12.content',
        'At Esquerra Republicana we have a firm commitment to internal democracy and membership participation. For this reason, we consider it essential to have tools that guarantee the highest integrity, transparency and privacy in all voting processes.\n\nWe have been trusting Vocdoni for years because it offers us a secure, auditable and easy-to-use system that allows us to organise digital votes with all guarantees and adapted to the needs of our organisation.'
      ),
      platformName: 'Esquerra Republicana',
      platformImage: logoErc,
      logo: logoErcRound,
    },
    {
      name: 'Arnau Bellavista',
      handle: t('testimonials_marquee.items.13.handle', 'Communications officer · Granollers Primàries'),
      rating: 5,
      title: t('testimonials_marquee.items.13.title', 'Digital participation for transparent primaries'),
      content: t(
        'testimonials_marquee.items.13.content',
        'At «Granollers Primàries» we understand digital participation as a key tool to expand and facilitate citizen participation. That is why we were looking for a platform that guaranteed neutrality, transparency and the highest security in voting processes. Vocdoni offers all of this, and that is why we chose it for our primaries and plan to continue using it in future consultations.'
      ),
      platformName: 'Granollers Primàries',
      platformImage: logoGranollersRound,
      logo: logoGranollersRound,
    },
    {
      name: 'Marc Martorell',
      handle: t('testimonials_marquee.items.14.handle', 'Spokesperson for the education sector · La Intersindical'),
      rating: 5,
      title: t('testimonials_marquee.items.14.title', 'Transparent and verifiable decisions for 100,000 teachers'),
      content: t(
        'testimonials_marquee.items.14.content',
        'At La Intersindical we believe that decisions affecting the entire teaching collective must be made by teachers themselves. That is why we needed a tool that guaranteed a transparent, neutral, and verifiable process. With Vocdoni we were able to bring this decision to nearly 100,000 professionals with the assurance that both the procedure and the result would be fully reliable.'
      ),
      platformName: 'La Intersindical',
      platformImage: logoIntersindicalRound,
      logo: logoIntersindicalRound,
    },
    {
      name: 'Alba Ferran Bagur',
      handle: t('testimonials_marquee.items.15.handle', 'Member of the national secretariat · USTEC·STEs (IAC)'),
      rating: 5,
      title: t('testimonials_marquee.items.15.title', 'A neutral and verifiable process for 100,000 teachers'),
      content: t(
        'testimonials_marquee.items.15.content',
        'When USTEC·STEs (IAC), together with other unions, decided to consult the nearly 100,000 teachers in Catalonia, we were clear that trust and transparency in the process were essential. With Vocdoni we found a very good solution, being a neutral and verifiable infrastructure that guaranteed both the integrity of the count and the privacy of voters. This allowed every teacher to vote only once, securely and anonymously. From the very first moment, Vocdoni has given us every facility, and if we need to run new consultations, we will most likely trust them again.'
      ),
      platformName: 'USTEC·STEs (IAC)',
      platformImage: logoUstecRound,
      logo: logoUstecRound,
    },
    {
      name: 'Gerard Palou',
      handle: t('testimonials_marquee.items.16.handle', 'Member of the Consell Rector · Foodcoop BCN'),
      rating: 5,
      title: t('testimonials_marquee.items.16.title', 'Hybrid voting so no member is left out of the assembly'),
      content: t(
        'testimonials_marquee.items.16.content',
        "Many FoodcoopBCN members can't always make it to the assembly, because of work, care duties or because they live far away. With hybrid voting, 30 members followed the assembly by livestream and voted securely from home. Those are voices an in-person-only assembly would have left out."
      ),
      platformName: 'Foodcoop BCN',
      platformImage: logoFoodcoopRound,
      logo: logoFoodcoopRound,
    },
    {
      name: 'Alba Fernández',
      handle: t('testimonials_marquee.items.17.handle', 'Board member · AFA Collserola'),
      rating: 5,
      title: t('testimonials_marquee.items.17.title', 'Remote voting so every family can take part'),
      content: t(
        'testimonials_marquee.items.17.content',
        "At the Escola Collserola families' association (AFA), we wanted the board election to reach every family, not just those who could come to the assembly. Every family has its own circumstances: work hours, young children, travel... With Vocdoni we made it possible for everyone to vote remotely, simply and securely."
      ),
      platformName: 'AFA Collserola',
      platformImage: logoAfaCollserolaRound,
      logo: logoAfaCollserolaRound,
    },
    {
      name: 'Alejandro Celada',
      handle: t('testimonials_marquee.items.18.handle', 'Founder · Henza'),
      rating: 5,
      title: t('testimonials_marquee.items.18.title', 'Verifiable voting, zero incidents and same-day support'),
      content: t(
        'testimonials_marquee.items.18.content',
        "At Henza we were looking for a verifiable voting platform with a Spanish-language interface for our clients' assemblies. With Vocdoni we ran two votes for an association of 76 members without a single incident, and every question we had was resolved the same day."
      ),
      platformName: 'Henza',
      platformImage: logoHenzaRound,
      logo: logoHenzaRound,
    },
    {
      name: 'Tonina Siquier',
      handle: t('testimonials_marquee.items.19.handle', 'Vice-president · GOB Mallorca'),
      rating: 5,
      title: t('testimonials_marquee.items.19.title', 'A first hybrid general assembly with first-rate support'),
      content: t(
        'testimonials_marquee.items.19.content',
        'At GOB it was the first time we enabled online voting for the general assembly. We ran a hybrid vote: members could vote online in the days before or in person on the day of the assembly. Vocdoni made both the logistics and participation easier for us, and the technical support was first-rate. The experience has been very positive and we will do it again.'
      ),
      platformName: 'GOB Mallorca',
      platformImage: logoGobRound,
      logo: logoGobRound,
    },
  ]
}
