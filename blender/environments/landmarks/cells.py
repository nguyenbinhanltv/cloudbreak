"""Where the pictures sit in the 4 x 4 sheets: name -> (column, row, width in cells), counted from the top left."""

FACADE = {
    'shutters': (0, 0, 1), 'casement': (1, 0, 1), 'open': (2, 0, 1), 'sliding': (3, 0, 1),
    'door': (0, 1, 1), 'roller': (1, 1, 1), 'shop': (2, 1, 1), 'glassdoor': (3, 1, 1),
    'vents': (0, 2, 1), 'rose': (1, 2, 1), 'arch': (2, 2, 1), 'temple': (3, 2, 1),
    'flats': (0, 3, 2), 'slit': (2, 3, 1), 'dark': (3, 3, 1),
}
TRAIN = {
    'win1': (0, 0, 1), 'win2': (1, 0, 1), 'win3': (2, 0, 1), 'win4': (3, 0, 1),
    'door': (0, 1, 1), 'grille': (1, 1, 1), 'fan': (2, 1, 1), 'cab': (3, 1, 1),
    'bogie': (0, 2, 2), 'under': (2, 2, 2),
    'lamp': (0, 3, 1), 'tail': (1, 3, 1), 'gangway': (2, 3, 1), 'plain': (3, 3, 1),
}
