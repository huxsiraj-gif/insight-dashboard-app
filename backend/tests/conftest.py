import os
import tempfile

# every test run gets its own empty database
os.environ["INSIGHT_DATA_DIR"] = tempfile.mkdtemp()
