function get_team_permalink(teamId) {
     return "/team/teamsche/" + teamId;
}
function get_league_permalink(leagueId) {
     return "/leagueinfo/" + leagueId;
}

function get_standings_permalink(slug, leagueId, isSlug = true) {
     if (slug && leagueId) {
          if (isSlug) {
               return `/bang-xep-hang/${slug}-${leagueId}/`;
          }
          return `/bang-xep-hang/${slugify(slug)}-${leagueId}/`;
     }

     return "";
}

function slugify(str) {
     if (!str) return "";

     return str
          .toString()
          .normalize("NFD") // tách dấu
          .replace(/[\u0300-\u036f]/g, "") // bỏ dấu
          .toLowerCase()
          .trim()
          .replace(/[^a-z0-9\s-]/g, "") // bỏ ký tự đặc biệt
          .replace(/\s+/g, "-") // space → -
          .replace(/-+/g, "-"); // gộp nhiều -
}
