/* data.js - All content lives here: edit names, posts, events, etc.
   When you add a backend later, replace these with API calls. */
const CONFIG = {
  appName: "Socialbook",
  postsPerPage: 4,
  // Demo account created automatically so you can log in right away.
  demoUser: { name: "Ab. Malek", email: "demo@socialbook.com", password: "demo1234" },
};

const IMG = "assets/images/";
const VIDEO_DIR = "assets/videos/";
// Accepts a name ("me-1" -> me-1.webp) or a full file name ("my-photo.jpg").
const hasExt = (name) => /\.(webp|jpe?g|png|gif|avif)$/i.test(name);
const avatar = (id) => encodeURI(`${IMG}avatars/${hasExt(id) ? id : id + ".webp"}`);
const video = (name) => encodeURI(VIDEO_DIR + name); // file in assets/videos/, e.g. "clip.mp4"
const photo = (id) => encodeURI(`${IMG}feed/${hasExt(id) ? id : id + ".webp"}`);

// "me" is replaced by the logged-in user's name at render time.
const PEOPLE = {
  me:     { name: "Ab. Malek" },
  mark:   { name: "Mark Zuckerberg", bio: "Building ways for people to connect.", work: "Meta", location: "California, USA" },
  bill:   { name: "Bill Gates", bio: "Reader, learner, and optimist.", work: "Gates Foundation", location: "Seattle, USA" },
  elon:   { name: "Elon Musk", bio: "Rockets, cars and big ideas.", work: "SpaceX", location: "Texas, USA" },
  jeff:   { name: "Jeff Bezos", bio: "Always day one.", work: "Blue Origin", location: "Washington, USA" },
  rony:   { name: "Rony Talukder", bio: "Web developer who loves clean code.", work: "Freelancer", location: "Mymensingh, Bangladesh" },
  mojib:  { name: "Sheikh Mujibur Rahman" },
  sazzad: { name: "Sazzad Shuvo", bio: "Designer and coffee fan.", work: "UI Studio", location: "Dhaka, Bangladesh" },
  alisha: { name: "Alisha Mona" },
  meheran:{ name: "Meheran" },
  jesika: { name: "Jesika" },
};

const QUOTES = {
  grit: "Never give up. The present grit of teeth will give you the title of winner for the rest of your life.",
  best: "Try to do the best you can in your life. Do it in such a way that no one before or after you can do it so well.",
  story: "Everyone has a story. You can't change the beginning, but with hard work you can rearrange the end.",
  sky: "Look up at the sky. We are not alone. The whole universe is friendly to us, and it gives its best to those who dream and work.",
};

// video = file name in assets/videos/ WITH extension (e.g. "clip.mp4"). Use instead of image.
// image = file name in assets/images/feed/ (without .webp). Omit for text-only posts.
const POSTS = [
  { author: "me",     date: "Feb 24, 2022, 7:00 pm", text: QUOTES.grit,  tags: ["#motivation", "#growth"], image: "me-1",  likes: 10500, comments: 3000 },
  { author: "mark",   date: "Feb 24, 2022, 7:00 pm", text: QUOTES.grit,  tags: ["#motivation"],            image: "mark",  likes: 10500, comments: 3000 },
  { author: "me",     date: "Feb 24, 2022, 7:00 pm", text: QUOTES.best,  tags: ["#growth"],                image: "me-2",  likes: 3500,  comments: 1500 },
  { author: "bill",   date: "Mar 1, 2022, 10:00 am", text: QUOTES.story, tags: ["#stories"],               image: "bill",  likes: 2500,  comments: 1000 },
  { author: "me",     date: "Feb 24, 2022, 7:00 pm", text: QUOTES.story, tags: ["#stories"],               image: "me-3",  likes: 2500,  comments: 1000 },
  { author: "elon",   date: "Jun 3, 2022, 11:00 am", text: QUOTES.story, tags: ["#stories", "#future"],    image: "elon",  likes: 2500,  comments: 1000 },
  { author: "me",     date: "Feb 24, 2022, 7:00 pm", text: QUOTES.sky,   tags: ["#dream"],                 image: "me-5",  likes: 2500,  comments: 1000 },
  { author: "jeff",   date: "Jul 24, 2022, 7:00 pm", text: QUOTES.story, tags: ["#stories"],               image: "jeff",  likes: 2500,  comments: 1000 },
  { author: "sazzad", date: "Feb 24, 2022, 7:00 pm", text: QUOTES.sky,   tags: ["#dream"],                 image: "sazzad",likes: 2500,  comments: 1000 },
  { author: "rony",   date: "Feb 24, 2022, 7:00 pm", text: QUOTES.sky,   tags: ["#dream"],                 image: "rony",  likes: 2500,  comments: 1000 },
  { author: "me",     date: "Feb 24, 2022, 7:00 pm", text: QUOTES.best,  tags: ["#growth"],                image: "me-4",  likes: 1800,  comments: 600 },
  { author: "mojib",  date: "Mar 4, 2022, 9:00 am",  text: QUOTES.grit,  tags: ["#history"],               image: "mojib", likes: 4200,  comments: 900 },
];

// Stories: bg = file in assets/images/stories/
const STORIES = [
  { who: "mark", bg: "story-2" }, { who: "bill", bg: "story-3" }, { who: "elon", bg: "story-4" }, { who: "jeff", bg: "story-5" },
];

const SHORTCUTS = [
  { name: "Web developers", img: "shortcut-1" }, { name: "Web design course", img: "shortcut-2" },
  { name: "Full-stack development", img: "shortcut-3" }, { name: "Website experts", img: "shortcut-4" },
];

const EVENTS = [
  { day: "13", month: "Mar", title: "Social media meetup", place: "Sherpur, Mymensingh" },
  { day: "23", month: "Jun", title: "Mobile marketing workshop", place: "Sherpur, Mymensingh" },
];

const CONTACTS = ["mark", "bill", "elon", "jeff", "mojib", "sazzad", "rony", "alisha", "meheran", "jesika"];
