"""The plants of the terraces. Each atlas has its plants in a file of its own."""
from floraset import current

for part in ('plants_rice', 'plants_verge', 'plants_grove'):
    if current().has(part):
        current().module(part)
