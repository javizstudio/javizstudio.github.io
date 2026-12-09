// Body Quest facts. Kept small and simple on purpose.
//
// Checked against (read on the day this game was built):
//   https://kidshealth.org/en/kids/muscles.html          (muscle pairs, flexor and extensor, joints, hinge and ball and socket, muscle kinds)
//   https://kidshealth.org/en/kids/heart.html            (arteries away, veins back, pulmonary and systemic loop, heart pumps faster when you exercise)
//   https://kidshealth.org/en/kids/lungs.html            (diaphragm moves down to breathe in, oxygen in, carbon dioxide out, air path, alveoli)
//   https://kidshealth.org/en/kids/digestive-system.html (mouth, oesophagus, stomach, small intestine, large intestine)
//   https://kidshealth.org/en/kids/teeth.html            (incisors cut, canines tear, molars grind)
//   https://kidshealth.org/en/kids/brain.html            (cerebrum, cerebellum, brain stem, five senses, upside down image on the retina)
//   https://kidshealth.org/en/kids/eyes.html             (cornea, pupil, lens, retina, optic nerve)
//   https://kidshealth.org/en/kids/sleep.html            (school-age children: 9 to 12 hours)
//   https://kidshealth.org/en/kids/wash-hands.html       (soap, about 20 seconds, rinse, dry)
//   https://www.nhs.uk/live-well/eat-well/food-guidelines-and-food-labels/the-eatwell-guide/ (food groups)
//   https://en.wikipedia.org/wiki/Human_skeleton         (around 206 bones in an adult, skull protects brain, ribs protect lungs and heart)
//
// Not from a source, so kept general: blood is always red (bright red with lots of oxygen, darker red with less).
// Veins can look blue through the skin. Heart rates in the game are made up numbers to show the idea.

/** An adult has 206 bones. */
export const ADULT_BONES = 206;

export const DIGESTIVE_ORDER = ["mouth", "oesophagus", "stomach", "small-intestine", "large-intestine"] as const;

/** One trip round the body, starting at the body cells. */
export const BLOOD_LOOP = ["body", "heart-right", "lungs", "heart-left"] as const;

export const SENSE_ORGAN: Record<string, string> = {
    sight: "eye",
    hearing: "ear",
    smell: "nose",
    taste: "tongue",
    touch: "skin",
};

/** The way light travels through the eye, then on to the brain. */
export const EYE_PATH = ["cornea", "pupil", "lens", "retina", "optic-nerve"] as const;

/** The way air travels when you breathe in. */
export const AIR_PATH = ["nose", "windpipe", "bronchi", "alveoli"] as const;

export const MESSAGE_PATH = ["see", "nerve-up", "brain", "nerve-down", "move"] as const;

export const HANDWASH_STEPS = ["wet", "soap", "scrub", "rinse", "dry"] as const;
export const HANDWASH_SECONDS = 20;

export const SLEEP_HOURS_SCHOOL_AGE = { min: 9, max: 12 };

export const TOOTH_JOB: Record<string, string> = {
    incisors: "cut",
    canines: "tear",
    molars: "grind",
};

export const FOOD_GROUP: Record<string, string> = {
    apple: "fruit-veg",
    carrot: "fruit-veg",
    bread: "starchy",
    rice: "starchy",
    egg: "protein",
    beans: "protein",
    milk: "dairy",
    cheese: "dairy",
};

export const BRAIN_PART_JOB: Record<string, string> = {
    cerebrum: "thinking",
    cerebellum: "balance",
    "brain-stem": "breathing",
};

/** Which muscle shortens (gets tighter) when the elbow bends. */
export const BEND_MUSCLE = "biceps";
export const STRAIGHTEN_MUSCLE = "triceps";
