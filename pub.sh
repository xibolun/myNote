#!/usr/bin/env bash
# Publish the reviewed source commit, never an uncommitted working directory.
set -euo pipefail
cd "$(dirname "$0")"
case "$(git remote get-url origin)" in
  git@github.com:xibolun/myNote|git@github.com:xibolun/myNote.git|https://github.com/xibolun/myNote|https://github.com/xibolun/myNote.git) ;;
  *) echo "Unexpected source repository" >&2; exit 1 ;;
esac
test "$(gh api user --jq .login)" = xibolun || { echo 'Expected GitHub account xibolun' >&2; exit 1; }
test -z "$(git status --porcelain)" || { echo 'Commit and merge source changes first.' >&2; exit 1; }
source_sha=$(git rev-parse HEAD)
check_source() {
  [[ "$source_sha" == "$(gh api repos/xibolun/myNote/commits/master --jq .sha)" ]] ||
    { echo 'Only the current master commit can be published.' >&2; exit 1; }
}
check_source
temp=$(mktemp -d)
trap 'rm -rf -- "$temp"' EXIT
repo=xibolun/xibolun.github.io
mkdir "$temp/source"
git archive HEAD | tar -x -C "$temp/source"
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' clone \
  --single-branch --branch master --depth 1 "https://github.com/$repo.git" "$temp/pages"
"$temp/source/scripts/build.sh" "$temp/site" "$temp/pages"

cd "$temp/pages"
git config --local user.name xibolun
git config --local user.email 14323159+xibolun@users.noreply.github.com
for identity in GIT_AUTHOR_IDENT GIT_COMMITTER_IDENT; do
  [[ "$(git var "$identity")" == "xibolun <14323159+xibolun@users.noreply.github.com> "* ]] ||
    { echo 'Unexpected Git identity' >&2; exit 1; }
done
# Keep files managed outside Hugo (including verification files and any CNAME).
rsync -a --exclude='/.git' --exclude='/.github' --exclude='/CNAME' "$temp/site/" ./
git add -A -- .
if git diff --cached --quiet; then
  echo 'Pages is already up to date.'
  exit 0
fi
git commit -qm "Publish myNote ${source_sha:0:12}"
check_source
git -c credential.helper= -c 'credential.helper=!gh auth git-credential' push origin HEAD:master
target=$(git rev-parse HEAD)
echo "Waiting for Pages build $target"
for attempt in {1..48}; do
  result=$(gh api "repos/$repo/pages/builds/latest" --jq '[.commit,.status] | join(" ")')
  if [[ "$result" == "$target errored" ]]; then break; fi
  if [[ "$result" == "$target built" ]]; then
    if curl -fsS --max-time 15 "https://xibolun.github.io/?v=$target" | cmp -s - index.html; then
      echo 'Verified https://xibolun.github.io/'
      exit 0
    fi
  fi
  sleep 6
done
echo 'Pushed, but the live build could not be verified.' >&2
exit 1
