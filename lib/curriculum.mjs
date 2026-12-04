export const CURRICULUM = [
  {
    slug: "physics",
    name: "Physics",
    categories: [
      {
        slug: "general-physics-mechanics",
        name: "General Physics & Mechanics",
        chapters: [
          { slug: "units-and-measurements", name: "Units and Measurements (Physics & Measurement)", aliases: [] },
          { slug: "kinematics", name: "Kinematics (Motion in 1D & 2D)", aliases: ["Kinematics", "Mechanics"], legacySlugs: ["mechanics"] },
          { slug: "laws-of-motion", name: "Laws of Motion", aliases: [] },
          { slug: "work-energy-and-power", name: "Work, Energy, and Power", aliases: [] },
          { slug: "rotational-motion", name: "Rotational Motion (System of Particles & Rigid Bodies)", aliases: [] },
          { slug: "gravitation", name: "Gravitation", aliases: [] },
          { slug: "mechanical-properties-of-solids-and-fluids", name: "Mechanical Properties of Solids and Fluids", aliases: [] },
        ],
      },
      {
        slug: "thermal-physics",
        name: "Thermal Physics",
        chapters: [
          { slug: "thermal-properties-of-matter", name: "Thermal Properties of Matter (Heat Transfer)", aliases: [] },
          { slug: "thermodynamics", name: "Thermodynamics", aliases: [] },
          { slug: "kinetic-theory-of-gases", name: "Kinetic Theory of Gases (KTG)", aliases: [] },
        ],
      },
      {
        slug: "oscillations-and-waves",
        name: "Oscillations & Waves",
        chapters: [
          { slug: "oscillations", name: "Oscillations (Simple Harmonic Motion)", aliases: [] },
          { slug: "waves", name: "Waves (Wave Motion & Sound Waves)", aliases: [] },
        ],
      },
      {
        slug: "electricity-and-magnetism",
        name: "Electricity & Magnetism (Electrodynamics)",
        chapters: [
          { slug: "electrostatics", name: "Electrostatics (Electric Charges, Fields, Potential & Capacitance)", aliases: ["Electrostatics"], legacySlugs: ["electrostatics"] },
          { slug: "current-electricity", name: "Current Electricity", aliases: ["Current electricity", "Electromagnetism"], legacySlugs: ["electromagnetism"] },
          { slug: "magnetic-effects-of-current-and-magnetism", name: "Magnetic Effects of Current and Magnetism", aliases: [] },
          { slug: "electromagnetic-induction", name: "Electromagnetic Induction (EMI)", aliases: [] },
          { slug: "alternating-current", name: "Alternating Current (AC)", aliases: [] },
          { slug: "electromagnetic-waves", name: "Electromagnetic Waves (EM Waves)", aliases: [] },
        ],
      },
      {
        slug: "optics",
        name: "Optics",
        chapters: [
          { slug: "ray-optics-and-optical-instruments", name: "Ray Optics and Optical Instruments", aliases: ["Ray Optics"] },
          { slug: "wave-optics", name: "Wave Optics", aliases: [] },
        ],
      },
      {
        slug: "modern-physics-and-electronics",
        name: "Modern Physics & Electronics",
        chapters: [
          { slug: "dual-nature-of-matter-and-radiation", name: "Dual Nature of Matter and Radiation", aliases: [] },
          { slug: "atoms", name: "Atoms", aliases: ["Modern Physics"] },
          { slug: "nuclei", name: "Nuclei", aliases: [] },
          { slug: "semiconductor-electronics", name: "Semiconductor Electronics (Electronic Devices)", aliases: [] },
        ],
      },
    ],
  },
  {
    slug: "chemistry",
    name: "Chemistry",
    categories: [
      {
        slug: "physical-chemistry",
        name: "Physical Chemistry",
        chapters: [
          { slug: "some-basic-concepts-of-chemistry", name: "Some Basic Concepts of Chemistry (Mole Concept)", aliases: ["Stoichiometry"], legacySlugs: ["stoichiometry"] },
          { slug: "atomic-structure", name: "Atomic Structure", aliases: ["Physical chemistry"], legacySlugs: ["physical-chemistry"] },
          { slug: "states-of-matter", name: "States of Matter (Gaseous & Liquid States) (JEE Advanced)", aliases: [] },
          { slug: "chemical-thermodynamics", name: "Chemical Thermodynamics", aliases: [] },
          { slug: "chemical-equilibrium", name: "Chemical Equilibrium", aliases: [] },
          { slug: "ionic-equilibrium", name: "Ionic Equilibrium", aliases: [] },
          { slug: "redox-reactions", name: "Redox Reactions", aliases: [] },
          { slug: "solid-state", name: "Solid State (JEE Advanced)", aliases: [] },
          { slug: "solutions", name: "Solutions", aliases: [] },
          { slug: "electrochemistry", name: "Electrochemistry", aliases: [] },
          { slug: "chemical-kinetics", name: "Chemical Kinetics", aliases: [] },
          { slug: "surface-chemistry", name: "Surface Chemistry (JEE Advanced)", aliases: [] },
          { slug: "nuclear-chemistry", name: "Nuclear Chemistry (JEE Advanced)", aliases: [] },
        ],
      },
      {
        slug: "inorganic-chemistry",
        name: "Inorganic Chemistry",
        chapters: [
          { slug: "classification-of-elements-and-periodicity", name: "Classification of Elements and Periodicity in Properties", aliases: [] },
          { slug: "chemical-bonding-and-molecular-structure", name: "Chemical Bonding and Molecular Structure", aliases: ["Chemical Bonding"], legacySlugs: ["chemical-bonding"] },
          { slug: "hydrogen", name: "Hydrogen (JEE Advanced)", aliases: [] },
          { slug: "s-block-elements", name: "s-Block Elements (JEE Advanced)", aliases: [] },
          { slug: "p-block-elements", name: "p-Block Elements (Groups 13 to 18)", aliases: [] },
          { slug: "d-and-f-block-elements", name: "d- and f-Block Elements", aliases: [] },
          { slug: "coordination-compounds", name: "Coordination Compounds", aliases: [] },
          { slug: "general-principles-and-processes-of-isolation-of-metals", name: "General Principles and Processes of Isolation of Metals (Metallurgy) (JEE Advanced)", aliases: ["Metallurgy"], legacySlugs: ["metallurgy"] },
          { slug: "environmental-chemistry", name: "Environmental Chemistry (JEE Advanced)", aliases: [] },
          { slug: "principles-of-qualitative-analysis", name: "Principles of Qualitative Analysis (Salt Analysis)", aliases: [] },
        ],
      },
      {
        slug: "organic-chemistry",
        name: "Organic Chemistry",
        chapters: [
          { slug: "purification-and-characterisation-of-organic-compounds", name: "Purification and Characterisation of Organic Compounds", aliases: [] },
          { slug: "some-basic-principles-of-organic-chemistry", name: "Some Basic Principles of Organic Chemistry (GOC & Isomerism)", aliases: ["Organic chemistry", "Basic principles", "Organic Reagents"], legacySlugs: ["organic-chemistry", "basic-principles"] },
          { slug: "hydrocarbons", name: "Hydrocarbons", aliases: ["Alkanes"], legacySlugs: ["alkanes"] },
          { slug: "organic-compounds-containing-halogens", name: "Organic Compounds Containing Halogens (Haloalkanes & Haloarenes)", aliases: [] },
          { slug: "alcohols-phenols-and-ethers", name: "Alcohols, Phenols, and Ethers", aliases: [] },
          { slug: "aldehydes-ketones-and-carboxylic-acids", name: "Aldehydes, Ketones, and Carboxylic Acids", aliases: [] },
          { slug: "organic-compounds-containing-nitrogen", name: "Organic Compounds Containing Nitrogen (Amines)", aliases: [] },
          { slug: "biomolecules", name: "Biomolecules", aliases: [] },
          { slug: "polymers", name: "Polymers (JEE Advanced)", aliases: [] },
          { slug: "chemistry-in-everyday-life", name: "Chemistry in Everyday Life (JEE Advanced)", aliases: [] },
          { slug: "principles-related-to-practical-chemistry", name: "Principles Related to Practical Chemistry", aliases: [] },
        ],
      },
    ],
  },
  {
    slug: "mathematics",
    name: "Mathematics",
    categories: [
      {
        slug: "algebra",
        name: "Algebra",
        chapters: [
          { slug: "sets-relations-and-functions", name: "Sets, Relations, and Functions", aliases: [] },
          { slug: "complex-numbers-and-quadratic-equations", name: "Complex Numbers and Quadratic Equations", aliases: [] },
          { slug: "matrices-and-determinants", name: "Matrices and Determinants", aliases: ["Matrices & Determinants"] },
          { slug: "permutations-and-combinations", name: "Permutations and Combinations", aliases: [] },
          { slug: "binomial-theorem-and-simple-applications", name: "Binomial Theorem and its Simple Applications", aliases: [] },
          { slug: "sequence-and-series", name: "Sequence and Series", aliases: [] },
          { slug: "logarithms", name: "Logarithms (JEE Advanced)", aliases: [] },
        ],
      },
      {
        slug: "calculus",
        name: "Calculus",
        chapters: [
          { slug: "limits-continuity-and-differentiability", name: "Limits, Continuity, and Differentiability", aliases: ["Calculus"], legacySlugs: ["calculus"] },
          { slug: "differentiation", name: "Differentiation (Method of Differentiation)", aliases: ["Differentiation"] },
          { slug: "applications-of-derivatives", name: "Applications of Derivatives", aliases: [] },
          { slug: "indefinite-integration", name: "Indefinite Integration", aliases: ["Indefinite Integrals"], legacySlugs: ["indefinite-integrals"] },
          { slug: "definite-integration", name: "Definite Integration", aliases: [] },
          { slug: "area-under-curves", name: "Area Under Curves (Applications of Integrals)", aliases: [] },
          { slug: "differential-equations", name: "Differential Equations", aliases: [] },
        ],
      },
      {
        slug: "coordinate-geometry",
        name: "Coordinate Geometry",
        chapters: [
          { slug: "straight-lines-and-pair-of-straight-lines", name: "Straight Lines (and Pair of Straight Lines)", aliases: ["Straight lines", "Coordinate geometry"], legacySlugs: ["straight-lines", "coordinate-geometry"] },
          { slug: "circles", name: "Circles", aliases: [] },
          { slug: "parabola", name: "Parabola", aliases: [] },
          { slug: "ellipse", name: "Ellipse", aliases: [] },
          { slug: "hyperbola", name: "Hyperbola", aliases: [] },
        ],
      },
      {
        slug: "vector-and-3d-geometry",
        name: "Vector & 3D Geometry",
        chapters: [
          { slug: "vector-algebra", name: "Vector Algebra", aliases: ["Vectors"] },
          { slug: "three-dimensional-geometry", name: "Three-Dimensional (3D) Geometry", aliases: ["3D Geometry"] },
        ],
      },
      {
        slug: "trigonometry",
        name: "Trigonometry",
        chapters: [
          { slug: "trigonometric-ratios-identities-and-equations", name: "Trigonometric Ratios, Identities, and Equations", aliases: ["Trigonometry"] },
          { slug: "inverse-trigonometric-functions", name: "Inverse Trigonometric Functions", aliases: [] },
          { slug: "properties-of-triangles", name: "Properties of Triangles (JEE Advanced)", aliases: [] },
        ],
      },
      {
        slug: "statistics-and-probability",
        name: "Statistics & Probability",
        chapters: [
          { slug: "statistics", name: "Statistics", aliases: [] },
          { slug: "probability", name: "Probability", aliases: [] },
        ],
      },
    ],
  },
];

export const CURRICULUM_CHAPTERS = CURRICULUM.flatMap((subject) =>
  subject.categories.flatMap((category) =>
    category.chapters.map((chapter) => ({
      ...chapter,
      subject: subject.name,
      subjectSlug: subject.slug,
      category: category.name,
      categorySlug: category.slug,
    })),
  ),
);
