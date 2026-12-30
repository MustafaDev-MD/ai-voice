"""Manually upload one verified app to its existing Space."""
import sys
from huggingface_hub import HfApi, CommitOperationAdd
from release import checked_files

demo = '--demo' in sys.argv
site = 'M-Mustafa-57/voxa-voice-demo' if demo else 'M-Mustafa-57/voxa-personal'
api = HfApi()
space = api.space_info(site)
assert space.private == (not demo) and space.sdk == "static" and api.whoami()['name'] == site.split('/')[0]
files = checked_files(demo)
operations = [CommitOperationAdd(path_in_repo=k, path_or_fileobj=v) for k,v in files.items()]
print(api.create_commit(site, repo_type='space', operations=operations, commit_message='Update Voxa voice assistant').oid)
